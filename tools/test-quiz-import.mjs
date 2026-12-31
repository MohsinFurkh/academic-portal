// node tools/test-quiz-import.mjs (Node 18+, Python 3, no network)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAX_QUIZ_BYTES, parseQuiz } from "../faculty/quiz-import.mjs";

const quiz = new URL("../quiz/", import.meta.url);
// Browser .js modules are untyped in this checkout. Load the pure helper as ESM.
const source = readFileSync(new URL("common.js", quiz)).toString("base64");
const { facultySnapshot } = await import("data:text/javascript;base64," + source);

// Use the same paper, SQLite store, marking and closure code as the classroom
// server. Nothing touches the instructor's database or a live session.
const [open, closed] = JSON.parse(execFileSync("python3", ["-B", "-c", `
import json, tempfile
from pathlib import Path
from test_store import Store, paper
with tempfile.TemporaryDirectory() as tmp:
    db = Store(Path(tmp) / "practice.sqlite3")
    run = db.run
    qid = run(db.create, paper(roster=["001","002","003","004","005","006","007"]))["id"]
    tickets = run(db.tickets, qid)["tickets"]
    cases = {"001":{"1":["A"],"2":["C","A"]}, "002":{"2":["A"]},
             "003":{}, "004":{"1":["A"],"2":["C"],"3":[]}}
    for ticket in tickets:
        sap = ticket["sapId"]
        if sap == "007": continue
        token = "token-" + sap
        a = run(db.join, dict(**ticket, name="Student "+sap, quizId=qid), "host", None, token)["attempt"]
        if sap == "006": continue
        run(db.student, "start", {"attemptId":a["_id"]}, "host", token)
        run(db.student, "save", dict(attemptId=a["_id"], revision=1, requestId="request-00000001",
            answers=cases.get(sap, {"3":["B"]}), events=[], submit=sap in cases), "host", token)
    current = run(db.monitor, qid)
    run(db.activate, qid, {"active":False})
    print(json.dumps([current, run(db.monitor, qid)]))
    db.db.close()
`], { cwd: quiz, encoding: "utf8" }));

const snapshot = facultySnapshot(open);
const roundTrip = value => parseQuiz(JSON.stringify(value));
const bySap = (report, id) => report.rows.find(r => r.sap === id);

test("server scores survive shuffling, exact sets, partial answers, penalties and blanks", () => {
  const report = roundTrip(snapshot);
  assert.equal(report.key, "quiz:" + open.quiz.id);
  assert.equal(report.state, "Open");
  assert.equal(report.exportedAt, open.now);
  assert.deepEqual(report.questions[0], { id:"1", label:"Question 1", max:0.3, topic:"Private topic" });
  assert.deepEqual(report.roster.map(r => r.sap).sort(), ["001","002","003","004","005","006","007"]);
  assert.deepEqual(bySap(report, "001").marks, {"1":0.3, "2":0.3, "3":0});
  assert.deepEqual(bySap(report, "002").marks, {"1":0, "2":-0.1, "3":0});
  assert.deepEqual(["001","002","003","004"].map(id => bySap(report, id).score), [0.6,-0.1,0,0.2]);
  for (const id of ["001","002","003","004"]) assert.equal(bySap(report, id).status, "graded");
});

test("opening, closing and ungraded states preserve attendance without assigning phantom zeros", () => {
  const before = roundTrip(snapshot);
  const after = roundTrip(facultySnapshot(closed));
  assert.equal(after.state, "Closed / draft");
  assert.equal(bySap(before, "005").status, "started");
  assert.equal(bySap(before, "005").score, null);
  assert.equal(bySap(after, "005").score, 0.3);
  for (const report of [before, after]) {
    for (const [id, status] of [["006","joined"], ["007","absent"]]) {
      const r = bySap(report, id);
      assert.equal(r.status, status);
      assert.equal(r.score, null);
      assert.deepEqual(r.marks, {});
    }
  }
  const ungraded = structuredClone(open);
  Object.assign(ungraded.rows[0], { graded:false, score:null });
  assert.equal(bySap(roundTrip(facultySnapshot(ungraded)), "001").status, "submitted");
  // Projecting a closed reading session must leave the historical record intact.
  assert.equal(closed.rows.find(r => r.sapId === "006").score, 0);
});

test("no questions, answer keys, selected options, codes, receipts or session details leave the monitor", () => {
  const json = JSON.stringify(snapshot);
  assert.doesNotMatch(json, /answers|correct|options|receipt|attemptId|requestId|explanation|violations|Choose for Q|Choice [ABC]/i);
  for (const r of open.rows) {
    assert(!json.includes(r._id));
    if (r.receipt) assert(!json.includes(r.receipt));
  }
  assert.deepEqual(Object.keys(snapshot.rows[0]).sort(), ["marks","name","sap","score","status"]);
  assert.throws(() => roundTrip(open));
  const inconsistent = structuredClone(open);
  inconsistent.rows[0].score = 1;
  assert.throws(() => facultySnapshot(inconsistent), /disagree/);
});

test("reject malformed, oversized, ambiguous and inconsistent snapshots", () => {
  for (const value of ["", "{", "null", "[]", " ".repeat(MAX_QUIZ_BYTES + 1), null]) {
    assert.throws(() => parseQuiz(value));
  }
  const bad = [
    d => d.id = "../assignments", d => d.format = "academic-quiz/v2",
    d => d.active = "true", d => d.exportedAt = -1, d => d.title = "",
    d => d.rows = [], d => d.rows.push(d.rows[0]), d => d.rows[0].sap = 1,
    d => d.rows[0].sap = "a/b", d => d.rows[0].name = "x".repeat(121),
    d => d.rows[0].status = "unrecognized", d => d.rows[0].status = "joined",
    d => d.rows[0].score = 0, d => d.rows[0].marks.pop(), d => d.rows[0].marks[0] = 0.2,
    d => d.rows[0].answers = {}, d => d.topics = [], d => d.topics[0] = {},
    d => d.negativeMarks = -1, d => d.marksPerQuestion = 0.001,
    d => Object.defineProperty(d, "__proto__", {value:{polluted:true}, enumerable:true}),
  ];
  for (const change of bad) {
    const invalid = structuredClone(snapshot);
    change(invalid);
    assert.throws(() => roundTrip(invalid), String(change));
  }
  assert.equal({}.polluted, undefined);
});
