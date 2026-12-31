"""SQLite is authoritative for admission, attempt transitions, time and marks."""
import hashlib
import json
import re
import secrets
import sqlite3
import time

from paper import (fields, grade, integer, require, sap_id, student_view, text,
                   validate_answers, validate_paper)

MINUTE = 60_000
EVENTS = ("tab/minimise", "window focus lost", "left full screen")
SCHEMA = """
CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    active INTEGER NOT NULL,
    entry_locked INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL,
    paper TEXT NOT NULL
);
-- Allocate a single seat per roster member. Claiming a ticket consumes it
-- atomically, even when two clients try to start at the same time.
CREATE TABLE IF NOT EXISTS seats (
    quiz TEXT NOT NULL REFERENCES quizzes(id),
    sap TEXT NOT NULL,
    code TEXT,
    session_hash TEXT UNIQUE,
    peer TEXT,
    expires INTEGER,
    attempt TEXT,
    due INTEGER,
    PRIMARY KEY(quiz, sap)
);
CREATE INDEX IF NOT EXISTS deadlines ON seats(due) WHERE due IS NOT NULL;
-- Keep submitted snapshots for receipt lookup, including pre-rescue versions.
CREATE TABLE IF NOT EXISTS submissions (
    receipt TEXT PRIMARY KEY,
    quiz TEXT NOT NULL,
    sap TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    FOREIGN KEY(quiz, sap) REFERENCES seats(quiz, sap)
);
PRAGMA user_version=1;
"""


def ticket():
    return "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(10))


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


class Store:
    """One connection used by the server's single database worker."""

    def __init__(self, path, clock=lambda: time.time_ns() // 1_000_000):
        self.clock = clock
        self.db = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        if self.db.execute("PRAGMA user_version").fetchone()[0] not in (0, 1):
            raise RuntimeError("Unsupported classroom database version.")
        if self.db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise RuntimeError("Check failed. Stop and recover the database from a verified backup.")
        self.db.executescript(SCHEMA)
        self.run(self.sweep)

    def run(self, operation, *args):
        # Take the writer lock BEFORE sampling server time and reading state.
        # The HTTP layer never acknowledges a change before this commits.
        with self.db:
            self.db.execute("BEGIN IMMEDIATE")
            now = self.clock()
            self.sweep(now)
            if operation != self.sweep:
                return operation(now, *args)

    def sweep(self, now):
        expired = self.db.execute("SELECT quiz,attempt FROM seats WHERE due<=?", (now,)).fetchall()
        papers = {}
        for row in expired:
            qid = row["quiz"]
            if qid not in papers:
                papers[qid] = self._paper(qid)
            a = json.loads(row["attempt"])
            self._submit(papers[qid], a, a["deadline"], "timeout")

    def _paper(self, qid):
        row = self.db.execute("SELECT active,entry_locked,paper FROM quizzes WHERE id=?", (qid,)).fetchone()
        require(row, "Quiz not found.", 404)
        return {**json.loads(row["paper"]), "active": bool(row["active"]),
                "entryLocked": bool(row["entry_locked"])}

    def _write(self, paper, a):
        due = a["deadline"] if a["status"] == "in-progress" else None
        self.db.execute("UPDATE seats SET attempt=?, due=? WHERE quiz=? AND sap=?",
                        (json.dumps(a), due, paper["id"], a["sapId"]))

    def _submit(self, paper, a, now, reason):
        if a["status"] == "submitted":
            return
        a.update(grade(paper, a["answers"]), status="submitted", submittedAt=now,
                 submitReason=reason, autoSubmitted=reason != "manual",
                 receipt=secrets.token_hex(8).upper(), revision=a["revision"] + 1)
        self._write(paper, a)
        self.db.execute("UPDATE seats SET code=NULL WHERE quiz=? AND sap=?", (paper["id"], a["sapId"]))
        self.db.execute("INSERT INTO submissions VALUES(?,?,?,?)",
                        (a["receipt"], paper["id"], a["sapId"], json.dumps(a)))

    def create(self, now, data):
        paper = validate_paper(data)
        qid = secrets.token_hex(12)
        paper.update(id=qid, createdAt=now, totalQuestions=len(paper["questions"]))
        self.db.execute("INSERT INTO quizzes(id,active,created,paper) VALUES(?,?,?,?)",
                        (qid, data["active"], now, json.dumps(paper)))
        self.db.executemany("INSERT INTO seats(quiz,sap,code) VALUES(?,?,?)",
                            ((qid, sap, ticket()) for sap in data["roster"]))
        return {"id": qid}

    def quizzes(self, now, faculty):
        sql = "SELECT id, active, entry_locked, created, json_extract(paper,'$.title') AS title FROM quizzes"
        if not faculty:
            sql += " WHERE active=1"
        rows = self.db.execute(sql + " ORDER BY created DESC, rowid DESC")
        items = []
        for row in rows:
            info = {"id": row["id"], "title": row["title"]}
            if row["entry_locked"]:
                info["entryLocked"] = True
            if faculty:
                info.update(active=bool(row["active"]), createdAt=row["created"])
            items.append(info)
        return {"quizzes": items}

    def monitor(self, now, qid):
        paper = self._paper(qid)
        seats = self.db.execute("""SELECT sap, attempt, code IS NOT NULL AS has_code
                                   FROM seats WHERE quiz=? ORDER BY sap""", (qid,))
        # Keep the existing attempts API intact. A replacement code can belong
        # to an existing attempt, so it cannot tell us who has yet to join.
        rows, unjoined = [], []
        for seat in seats:
            if seat["attempt"] is None:
                unjoined.append(seat["sap"])
            else:
                rows.append({**json.loads(seat["attempt"]), "resumeAllowed": bool(seat["has_code"])})
        return {"now": now, "quiz": paper, "rows": rows, "unjoined": unjoined}

    def tickets(self, now, qid):
        self._paper(qid)
        rows = self.db.execute("SELECT sap,code FROM seats WHERE quiz=? AND code IS NOT NULL ORDER BY sap", (qid,))
        return {"tickets": [{"sapId": r["sap"], "code": r["code"]} for r in rows]}

    def lock_entry(self, now, qid, data):
        fields(data, "locked")
        require(type(data["locked"]) is bool)
        require(self._paper(qid)["active"], "The quiz is closed.", 409)
        self.db.execute("UPDATE quizzes SET entry_locked=? WHERE id=?", (data["locked"], qid))
        return {"entryLocked": data["locked"]}

    def activate(self, now, qid, data):
        fields(data, "active")
        active = data["active"]
        require(type(active) is bool)
        paper = self._paper(qid)
        if not active:
            rows = self.db.execute("SELECT attempt FROM seats WHERE quiz=? AND attempt IS NOT NULL", (qid,))
            for row in rows.fetchall():
                self._submit(paper, json.loads(row["attempt"]), now, "closed")
        if active != paper["active"]:
            self.db.execute("UPDATE quizzes SET active=?, entry_locked=0 WHERE id=?", (active, qid))
        return {"active": active}

    def intervene(self, now, qid, action, data):
        if action == "submit":
            fields(data, "sapId")
        else:
            fields(data, "sapId", "extraMinutes")
        sap = sap_id(data["sapId"])
        paper = self._paper(qid)
        row = self.db.execute("SELECT attempt FROM seats WHERE quiz=? AND sap=?", (qid, sap)).fetchone()
        require(row, "SAP ID is not on this roster.", 404)
        a = json.loads(row["attempt"]) if row["attempt"] else None
        if action == "submit":
            require(a, "No attempt to submit.", 409)
            self._submit(paper, a, now, "faculty")
            return {"submitted": True}

        require(paper["active"], "Activate the quiz before issuing a replacement.", 409)
        require(a or not paper["entryLocked"], "Unlock entry before admitting a new student.", 409)
        extra = integer(data["extraMinutes"], 0, 180, "Extra minutes")
        if not a or a["startedAt"] is None:
            require(extra == 0, "The timer has not started. Use zero extra minutes.")
        if a:
            if a["startedAt"] is not None:
                a["deadline"] += extra * MINUTE
                require(a["deadline"] > now, "Grant enough time to move the original deadline into the future.")
                a["extraMinutes"] += extra
                a["status"] = "in-progress"
            else:
                a["status"] = "reading"
            a.update(revision=a["revision"] + 1, generation=a["generation"] + 1,
                     lastRequestId=None, limit=max(a["limit"], a["violations"] + 1),
                     receipt=None, submittedAt=None, submitReason=None, autoSubmitted=False,
                     score=None, maxScore=None, correctCount=None, graded=False)
            self._write(paper, a)
        code = ticket()
        self.db.execute("""UPDATE seats SET code=?, session_hash=NULL, peer=NULL, expires=NULL
                           WHERE quiz=? AND sap=?""", (code, qid, sap))
        return {"code": code}

    def _seat(self, token, peer, now):
        return self.db.execute("""SELECT quiz,attempt FROM seats
                                  WHERE session_hash=? AND peer=? AND expires>?""",
                               (digest(token), peer, now)).fetchone() if token else None

    def join(self, now, data, peer, old_token, new_token):
        fields(data, "quizId", "sapId", "name", "code")
        qid = text(data["quizId"], 64, "quiz")
        sap = sap_id(data["sapId"])
        name = text(data["name"], 120, "name")
        require("\n" not in name and "\r" not in name and "\t" not in name, "Enter your full name.")
        code = text(data["code"], 32, "code").upper().replace("-", "").replace(" ", "")
        row = self.db.execute("""SELECT s.attempt,s.code FROM seats s JOIN quizzes q ON q.id=s.quiz
                                 WHERE s.quiz=? AND s.sap=? AND q.active=1""", (qid, sap)).fetchone()
        require(row and row["code"] and secrets.compare_digest(row["code"].encode(), code.encode()),
                "Check the open quiz, SAP ID and unused admission code with your instructor.", 403)
        old = self._seat(old_token, peer, now)
        require(not old or json.loads(old["attempt"])["status"] == "submitted",
                "This browser already has an attempt. Reload to resume.", 409)
        paper = self._paper(qid)
        require(row["attempt"] or not paper["entryLocked"], "Entry is locked. Ask your instructor.", 403)
        if row["attempt"]:
            a = json.loads(row["attempt"])
            a["lastSeenAt"] = now
        else:
            a = dict(_id=secrets.token_hex(16), name=name, sapId=sap, status="reading",
                     readyAt=now + paper["readingMinutes"] * MINUTE, startedAt=None, deadline=None,
                     extraMinutes=0, order=[], answers={}, violations=0, violationLog=[],
                     limit=paper["maxViolations"], revision=0, generation=0, lastRequestId=None,
                     receipt=None, submitReason=None, submittedAt=None, lastSeenAt=now,
                     totalQuestions=paper["totalQuestions"], score=None, graded=False)
        self.db.execute("""UPDATE seats SET code=NULL,session_hash=?,peer=?,expires=?
                           WHERE quiz=? AND sap=?""", (digest(new_token), peer, now + 720 * MINUTE, qid, sap))
        self._write(paper, a)
        return student_view(paper, a, now, show_paper=False)

    def student(self, now, action, data, peer, token):
        seat = self._seat(token, peer, now)
        require(seat, "Session unavailable. Ask your instructor for a new admission code.", 401)
        paper = self._paper(seat["quiz"])
        a = json.loads(seat["attempt"])
        if action != "state":
            require(data.get("attemptId") == a["_id"], "Attempt changed. Reload this page.", 409)
        if action == "leave":
            fields(data, "attemptId")
            require(a["status"] == "submitted", "Your attempt is still open.", 409)
            self.db.execute("UPDATE seats SET session_hash=NULL, peer=NULL, expires=NULL WHERE session_hash=?",
                            (digest(token),))
            return {"left": True}
        if action == "start":
            fields(data, "attemptId")
            if a["status"] == "reading":
                require(paper["active"] and now >= a["readyAt"], "Reading time has not elapsed.", 409)
                order = [q["id"] for q in paper["questions"]]
                if paper["shuffle"]:
                    secrets.SystemRandom().shuffle(order)
                a.update(status="in-progress", startedAt=now, lastSeenAt=now, order=order,
                         deadline=now + paper["durationMinutes"] * MINUTE, revision=a["revision"] + 1)
                self._write(paper, a)
        if action == "save":
            self._save(now, paper, a, data)
        return student_view(paper, a, now, show_paper=action in ("state", "start"))

    def _save(self, now, paper, a, data):
        fields(data, "attemptId", "revision", "answers", "events", "submit", "requestId")
        request_id = text(data["requestId"], 64, "request ID")
        require(re.fullmatch(r"[a-zA-Z0-9_-]{16,64}", request_id))
        if a["status"] == "submitted" or a["lastRequestId"] == request_id:
            return  # A retry after a lost response cannot count the same event twice.
        require(a["status"] == "in-progress" and paper["active"], "Quiz is not running.", 409)
        require(type(data["revision"]) is int and data["revision"] == a["revision"],
                "Another save has already been recorded. Reload to check your answers.", 409)
        validate_answers(paper, data["answers"])
        events = data["events"]
        require(type(data["submit"]) is bool and isinstance(events, list) and
                len(events) <= 10 and all(e in EVENTS for e in events))
        a["violationLog"].extend({"kind": e, "at": now} for e in events)
        a.update(answers=data["answers"], violations=len(a["violationLog"]), lastRequestId=request_id,
                 lastSeenAt=now)
        if a["violations"] >= a["limit"]:
            self._submit(paper, a, now, "violations")
        elif data["submit"]:
            self._submit(paper, a, now, "manual")
        else:
            a["revision"] += 1
            self._write(paper, a)
