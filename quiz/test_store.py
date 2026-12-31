"""Local quiz invariants, using only synthetic data and a controllable server clock."""
import json
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from threading import Barrier

from paper import Problem, grade, validate_answers, validate_paper
from store import MINUTE, Store


def paper(**changes):
    questions = [
        dict(id=str(i), question=f"Choose for Q{i}", topic="Private topic",
             explanation="Private explanation", multi=i == 2, shuffleOptions=True,
             options=[dict(key=k, text=f"Choice {k}") for k in "ABC"], correct=keys)
        for i, keys in enumerate([["A"], ["A", "C"], ["B"]], 1)
    ]
    return dict(title="Practice", instructions="Read carefully", durationMinutes=5,
                readingMinutes=0, marksPerQuestion=0.3, negativeMarks=0.1,
                maxViolations=2, shuffle=True, active=True,
                roster=["001", "002", "003"], questions=questions) | changes


class PaperTests(unittest.TestCase):
    def test_exact_match_and_decimal_penalties(self):
        # A reordered set is correct, a partial set is wrong, blanks are free.
        for answers, score, correct in [
            ({"1": ["A"], "2": ["C", "A"]}, 0.6, 2),
            ({"1": ["A"], "2": ["C"], "3": []}, 0.2, 1),
            ({"2": ["A", "B", "C"], "3": ["A"]}, -0.2, 0),
            ({}, 0, 0),
        ]:
            with self.subTest(answers=answers):
                self.assertEqual(grade(paper(), answers),
                                 dict(score=score, correctCount=correct, maxScore=0.9, graded=True))

    def test_reject_invalid_settings_and_rosters(self):
        for change in [
            dict(durationMinutes=True), dict(readingMinutes=-1), dict(maxViolations=11),
            dict(negativeMarks=0.001), dict(marksPerQuestion=float("nan")),
            dict(marksPerQuestion=0), dict(roster=[]), dict(roster=["1", "1"]),
            dict(roster=["1,2"]), dict(questions=[]), dict(active=1), dict(createdAt=42),
        ]:
            with self.subTest(change=change), self.assertRaises(Problem):
                validate_paper(paper(**change))

    def test_reject_ungradable_questions(self):
        for change in [
            dict(id="2"), dict(question=" "), dict(correct=[]), dict(correct=["D"]),
            dict(multi=True, correct=["A", "A"]), dict(correct=["A", "B"]),
            dict(options=[{"key": "A", "text": "one"}, {"key": "A", "text": "two"}]),
        ]:
            data = paper()
            data["questions"][0].update(change)
            with self.subTest(change=change), self.assertRaises(Problem):
                validate_paper(data)

    def test_reject_unknown_duplicate_and_malformed_answers(self):
        for answers in [
            [], {"1": "A"}, {"1": ["Z"]}, {"1": ["A", "B"]}, {"2": ["C", "C"]},
            {"2": [[]]}, {"99": []},
        ]:
            with self.subTest(answers=answers), self.assertRaises(Problem):
                validate_answers(paper(), answers)


class StoreTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.sqlite3"
        self.now = 1_800_000_000_000
        self.open_store()

    def open_store(self):
        self.store = Store(self.path, clock=lambda: self.now)
        self.addCleanup(self.store.db.close)

    def run_db(self, operation, *args):
        return self.store.run(getattr(self.store, operation), *args)

    def create(self, **changes):
        self.qid = self.run_db("create", paper(**changes))["id"]
        self.codes = {t["sapId"]: t["code"] for t in self.run_db("tickets", self.qid)["tickets"]}

    def credentials(self, sap="001", code=None):
        return dict(quizId=self.qid, sapId=sap, name="Test Student", code=code or self.codes[sap])

    def join(self, sap="001", *, code=None, peer="host", token="one", old=None):
        state = self.run_db("join", self.credentials(sap, code), peer, old, token)
        self.assertNotIn("questions", state["quiz"])
        return state["attempt"]

    def student(self, action="state", data=None, *, peer="host", token="one"):
        return self.run_db("student", action, data or {}, peer, token)

    def start(self, attempt, **session):
        return self.student("start", {"attemptId": attempt["_id"]}, **session)

    def save_data(self, attempt, **changes):
        return dict(attemptId=attempt["_id"], revision=attempt["revision"],
                    requestId=f"request-{attempt['revision']:08d}", answers={"1": ["A"]},
                    events=[], submit=False) | changes

    def row(self, sap="001"):
        rows = self.run_db("monitor", self.qid)["rows"]
        return next(r for r in rows if r["sapId"] == sap)

    def rescue(self, extra=0):
        return self.run_db("intervene", self.qid, "rescue", dict(sapId="001", extraMinutes=extra))["code"]

    @contextmanager
    def rejects(self, status):
        with self.assertRaises(Problem) as caught:
            yield
        self.assertEqual(caught.exception.status, status)

    def test_draft_roster_and_single_browser_admission(self):
        self.create(active=False)
        self.assertEqual(self.run_db("quizzes", False)["quizzes"], [])
        self.assertFalse(self.run_db("quizzes", True)["quizzes"][0]["active"])
        with self.rejects(403):
            self.join()
        self.run_db("activate", self.qid, {"active": True})
        self.assertEqual(self.run_db("quizzes", False)["quizzes"],
                         [{"id": self.qid, "title": "Practice"}])
        for sap in ("001", "unknown"):
            with self.rejects(403):
                self.join(sap, code="invalid")
        self.join()
        with self.rejects(403):
            self.join(token="other")
        with self.rejects(409):
            self.join("002", old="one", token="two")
        self.assertEqual(self.join("002", token="two")["sapId"], "002")
        self.assertEqual([t["sapId"] for t in self.run_db("tickets", self.qid)["tickets"]], ["003"])

    def test_concurrent_claim_has_only_one_winner(self):
        self.create()
        other = Store(self.path, clock=lambda: self.now)
        self.addCleanup(other.db.close)
        gate = Barrier(2, timeout=5)

        def claim(store, token):
            gate.wait()
            try:
                store.run(store.join, self.credentials(), "host", None, token)
                return 200
            except Problem as error:
                return error.status

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(claim, [self.store, other], ["one", "two"]))
        self.assertCountEqual(results, [200, 403])
        self.assertEqual(len(self.run_db("monitor", self.qid)["rows"]), 1)

    def test_reading_gate_redaction_and_idempotent_start(self):
        self.create(readingMinutes=1)
        a = self.join()
        self.assertNotIn("questions", self.student()["quiz"])
        self.now = a["readyAt"] - 1
        with self.rejects(409):
            self.start(a)
        with self.rejects(409):
            self.student("save", self.save_data(a))
        self.now += 1
        state = self.start(a)
        self.assertEqual(state["attempt"]["deadline"], self.now + 5 * MINUTE)
        self.assertCountEqual(state["attempt"]["order"], ["1", "2", "3"])
        for q in state["quiz"]["questions"]:
            self.assertEqual(set(q), {"id", "question", "multi", "shuffleOptions", "options"})
        self.assertNotIn("roster", state["quiz"])
        self.now += MINUTE
        self.assertEqual(self.start(a)["attempt"], state["attempt"])

    def test_session_requires_correct_peer_token_and_attempt(self):
        self.create()
        a = self.join()
        with self.rejects(401):
            self.student(peer="different-host")
        with self.rejects(401):
            self.student(token="unrelated")
        with self.rejects(409):
            self.student("start", {"attemptId": "another-attempt"})
        with self.rejects(409):
            self.student("leave", {"attemptId": a["_id"]})
        self.now += 720 * MINUTE
        with self.rejects(401):
            self.student()

    def test_save_retries_conflicts_and_violation_limit(self):
        self.create()
        a = self.start(self.join())["attempt"]
        for change in [dict(score=99), dict(events=["invented"]), dict(answers={"1": ["Z"]}),
                       dict(submit=1), dict(deadline=0), dict(revision=True)]:
            with self.subTest(change=change), self.assertRaises(Problem):
                self.student("save", self.save_data(a, **change))
        self.assertEqual(self.student()["attempt"], a)
        data = self.save_data(a, events=["tab/minimise"])
        first = self.student("save", data)
        self.assertNotIn("questions", first["quiz"])
        saved = first["attempt"]
        self.assertEqual(saved["violations"], 1)
        self.now += 500
        self.assertEqual(self.student("save", data)["attempt"], saved)
        with self.rejects(409):
            self.student("save", self.save_data(a, requestId="other-tab-request", answers={}))
        final = self.student("save", self.save_data(saved, events=["left full screen"]))["attempt"]
        self.assertEqual(final["submitReason"], "violations")
        self.assertEqual(final["violations"], 2)
        self.assertEqual(self.row()["violationLog"][-1], {"at": self.now, "kind": "left full screen"})

    def test_manual_submission_immutable_receipt_and_logout(self):
        self.create()
        a = self.start(self.join())["attempt"]
        data = self.save_data(a, submit=True)
        final = self.student("save", data)["attempt"]
        self.assertTrue(final["receipt"])
        self.assertEqual(final["submitReason"], "manual")
        self.assertTrue({"score", "correctCount", "graded"}.isdisjoint(final))
        self.assertNotIn("questions", self.student()["quiz"])
        self.assertEqual(self.student("save", data)["attempt"], final)
        self.assertEqual(self.student("save", self.save_data(final, answers={}))["attempt"], final)
        self.assertEqual(self.row()["score"], 0.3)
        self.student("leave", {"attemptId": final["_id"]})
        with self.rejects(401):
            self.student()

    def test_timeout_rejects_late_edits_even_at_exact_boundary(self):
        self.create()
        a = self.start(self.join())["attempt"]
        self.now = a["deadline"] - 1
        saved = self.student("save", self.save_data(a))["attempt"]
        self.now += 1
        final = self.student("save", self.save_data(saved, answers={}, submit=True))["attempt"]
        self.assertEqual(final["submitReason"], "timeout")
        self.assertEqual(final["answers"], saved["answers"])
        self.assertEqual(final["submittedAt"], a["deadline"])

    def test_restart_recovers_answers_session_and_overdue_attempt(self):
        self.create()
        a = self.start(self.join())["attempt"]
        saved = self.student("save", self.save_data(a))["attempt"]
        self.store.db.close()
        self.open_store()
        self.assertEqual(self.student()["attempt"], saved)
        self.store.db.close()
        self.now = a["deadline"] + MINUTE
        self.open_store()
        row = self.row()
        self.assertEqual(row["submittedAt"], a["deadline"])
        self.assertEqual(row["submitReason"], "timeout")
        self.assertEqual(row["score"], 0.3)
        self.assertEqual(self.student()["attempt"]["receipt"], row["receipt"])

    def test_rescue_rebinds_session_and_preserves_original_submission(self):
        self.create(maxViolations=1)
        a = self.start(self.join())["attempt"]
        final = self.student("save", self.save_data(a, events=["tab/minimise"]))["attempt"]
        self.now = a["deadline"] + MINUTE
        with self.rejects(400):
            self.rescue(extra=1)
        self.assertEqual(self.student()["attempt"], final)
        code = self.rescue(extra=2)
        with self.rejects(401):
            self.student()
        self.assertTrue(self.row()["resumeAllowed"])
        session = {"peer": "new-host", "token": "new-session"}
        resumed = self.join(code=code, **session)
        self.assertEqual(resumed["generation"], final["generation"] + 1)
        self.assertEqual(resumed["deadline"], a["deadline"] + 2 * MINUTE)
        self.assertIsNone(resumed["receipt"])
        self.assertIsNone(self.row()["score"])
        for key in ("_id", "order", "startedAt", "answers", "violations"):
            self.assertEqual(resumed[key], final[key])
        with self.rejects(403):
            self.join(code=code)
        new = self.student("save", self.save_data(resumed, answers={}, submit=True), **session)
        self.assertNotEqual(new["attempt"]["receipt"], final["receipt"])
        snapshot = self.store.db.execute("SELECT snapshot FROM submissions WHERE receipt=?",
                                         (final["receipt"],)).fetchone()
        self.assertEqual(json.loads(snapshot[0])["answers"], final["answers"])

    def test_replacement_before_start_preserves_reading_gate(self):
        self.create(readingMinutes=2)
        replacement = self.rescue()
        with self.rejects(403):
            self.join()
        a = self.join(code=replacement)
        self.now += MINUTE
        with self.rejects(400):
            self.rescue(extra=1)
        code = self.rescue()
        resumed = self.join(code=code, token="two")
        self.assertEqual(resumed["readyAt"], a["readyAt"])
        with self.rejects(409):
            self.start(resumed, token="two")

    def test_interrupted_replacement_keeps_original_session_and_deadline(self):
        self.create()
        a = self.start(self.join())["attempt"]
        saved = self.student("save", self.save_data(a))["attempt"]
        self.store.db.execute("""CREATE TEMP TRIGGER fail_reissue BEFORE UPDATE OF code ON seats
                                 BEGIN SELECT RAISE(ABORT, 'simulated storage error'); END""")
        with self.assertRaises(sqlite3.IntegrityError):
            self.rescue(extra=4)
        self.assertEqual(self.student()["attempt"], saved)
        self.assertFalse(self.row()["resumeAllowed"])
        self.store.db.execute("DROP TRIGGER fail_reissue")
        code = self.rescue(extra=1)
        with self.rejects(401):
            self.student("save", self.save_data(saved, answers={}))
        resumed = self.join(code=code, token="two")
        self.assertEqual(resumed["answers"], saved["answers"])
        self.assertEqual(resumed["deadline"], saved["deadline"] + MINUTE)
        with self.rejects(409):
            self.student("save", self.save_data(saved, answers={}), token="two")

    def test_entry_lock_stops_new_arrivals_but_allows_existing_students_and_rescue(self):
        self.create()
        a = self.join()
        self.run_db("lock_entry", self.qid, {"locked": True})
        self.store.db.close()
        self.open_store()
        self.assertTrue(self.run_db("quizzes", False)["quizzes"][0]["entryLocked"])
        with self.rejects(403):
            self.join("002", token="late")
        a = self.start(a)["attempt"]
        saved = self.student("save", self.save_data(a))["attempt"]
        code = self.rescue()
        resumed = self.join(code=code, token="new")
        self.assertEqual(resumed["answers"], saved["answers"])
        result = self.student("save", self.save_data(resumed, submit=True), token="new")
        self.assertEqual(result["attempt"]["status"], "submitted")
        self.run_db("lock_entry", self.qid, {"locked": False})
        self.assertEqual(self.join("002", token="late")["status"], "reading")

    def test_close_finalizes_reading_and_running_attempts_once(self):
        self.create()
        self.start(self.join())
        self.join("002", token="two")
        self.run_db("activate", self.qid, {"active": False})
        for sap in ("001", "002"):
            self.assertEqual(self.row(sap)["submitReason"], "closed")
        with self.rejects(403):
            self.join("003", token="three")
        with self.rejects(409):
            self.rescue()
        self.run_db("activate", self.qid, {"active": True})
        prior = self.row()
        self.run_db("intervene", self.qid, "submit", {"sapId": "001"})
        self.assertEqual(self.row(), prior)
        self.assertNotIn("questions", self.start(prior)["quiz"])

    def test_roster_reconciliation_survives_replacement_close_and_reopen(self):
        self.create()
        report = self.run_db("monitor", self.qid)
        self.assertEqual(report["unjoined"], ["001", "002", "003"])
        self.assertEqual(report["rows"], [])
        self.assertFalse(any(code in json.dumps(report) for code in self.codes.values()))
        reading = self.join()
        self.assertNotIn("unjoined", self.student())
        self.assertNotIn("unjoined", self.student()["quiz"])
        self.start(self.join("002", token="two"), token="two")
        self.rescue()
        report = self.run_db("monitor", self.qid)
        self.assertEqual(report["unjoined"], ["003"])
        self.assertTrue(self.row()["resumeAllowed"])
        self.run_db("activate", self.qid, {"active": False})
        self.assertIsNone(self.row("001")["startedAt"])
        self.assertIsNotNone(self.row("002")["startedAt"])
        self.assertEqual(self.row("002")["score"], 0)
        receipt = self.row("001")["receipt"]
        self.run_db("activate", self.qid, {"active": True})
        code = self.rescue()
        resumed = self.join(code=code, token="new")
        self.assertEqual(resumed["_id"], reading["_id"])
        self.assertEqual(resumed["status"], "reading")
        self.start(resumed, token="new")
        self.assertEqual(self.run_db("monitor", self.qid)["unjoined"], ["003"])
        self.assertIsNotNone(self.store.db.execute(
            "SELECT 1 FROM submissions WHERE receipt=?", (receipt,)).fetchone())

    def test_cleared_responses_persist_and_do_not_cost_marks(self):
        self.create()
        a = self.start(self.join())["attempt"]
        a = self.student("save", self.save_data(a, answers={"1": ["B"], "2": ["C"]}))["attempt"]
        blank = {"1": [], "2": []}
        self.student("save", self.save_data(a, answers=blank))
        resumed = self.student()["attempt"]
        self.assertEqual(resumed["answers"], blank)
        self.student("save", self.save_data(resumed, answers=blank, submit=True))
        self.assertEqual(self.row()["score"], 0)
        self.assertEqual(self.row()["correctCount"], 0)

    def test_failed_receipt_insert_rolls_back_entire_submission(self):
        self.create()
        a = self.start(self.join())["attempt"]
        self.store.db.execute("""CREATE TEMP TRIGGER fail_snapshot BEFORE INSERT ON submissions
                                 BEGIN SELECT RAISE(ABORT, 'simulated storage error'); END""")
        with self.assertRaises(sqlite3.IntegrityError):
            self.student("save", self.save_data(a, submit=True))
        self.assertEqual(self.student()["attempt"], a)
        self.store.db.execute("DROP TRIGGER fail_snapshot")
        self.run_db("intervene", self.qid, "submit", {"sapId": "001"})
        self.assertEqual(self.row()["submitReason"], "faculty")
        self.assertEqual(self.row()["score"], 0)
