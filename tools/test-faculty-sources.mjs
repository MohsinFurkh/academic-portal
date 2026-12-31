// Run with node --test tools/test-faculty-sources.mjs. All identities are synthetic.
import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAssessment, summary } from "../faculty/normalize.mjs";

const ts = ms => ({toMillis: () => ms});
const paper = {
  id: "synthetic", title: "Unit test", active: true, deadline: ts(100),
  questions: [{id:"q1", question:"Reason", marks:3}, {id:"q2", question:"Apply", marks:2}],
};
const key = {roster:["001", "002", "003", "004"], rubric:{q1:"private rubric"}};
const bySap = (data, sap) => data.rows.find(row => row.sap === sap);
const assignment = (subs, claims = [], grades = [], now = 50) =>
  normalizeAssessment("assignment", paper, key, subs, claims, grades, now);
const sub = {
  id:"sectionA", kind:"group", gname:"Common display name", confirmed:true, status:"submitted",
  members:["001","002"], memberNames:{"001":"Student A","002":"Student B"},
  answers:{q1:"private answer"}, submittedAt:ts(30),
};
const evaluation = {
  id:sub.id, gradedAt:ts(40), marks:{q1:3,q2:1.5}, groupScore:4.5, maxScore:5,
  overall:"Sound approach", feedback:{q2:"Check units."},
  members:{"001":{score:5, comment:"Strong"}, "002":{score:0, comment:"Needs revision"}},
};

test("The list projection exposes only the title, assessment reference and entry state", () => {
  assert.deepEqual(summary("exam", paper), {
    key:"exam:synthetic", kind:"exam", id:"synthetic", title:"Unit test", state:"Active",
  });
  for (const [modifier, state] of [[{draft:true}, "Draft"], [{closedAt:ts(30)}, "Closed"], [{}, "Inactive"]]) {
    assert.equal(summary("exam", {...paper, active:false, ...modifier}).state, state);
  }
  assert.equal(summary("assignment", paper, 99).state, "Open");
  assert.equal(summary("assignment", paper, 100).state, "Closed");
});

test("Exam absence, started, unmarked and graded zero remain distinct", () => {
  const report = normalizeAssessment("exam", paper, key, [
    {sapId:"002", name:"B", status:"in-progress", graded:true, marks:{q1:1}, score:1},
    {sapId:"003", name:"C", status:"submitted", graded:false, score:0},
    {sapId:"004", name:"D", status:"submitted", graded:true, score:0, marks:{q1:0,q2:null},
      feedback:{q1:"Retry"}, overall:"private metadata", email:"private email", answers:{q2:"private answer"}, userAgent:"private UA"},
  ]);
  assert.deepEqual(report.rows.map(r => r.status), ["absent","started","submitted","graded"]);
  assert.deepEqual(report.rows.map(r => r.score), [null,null,null,0]);
  assert.deepEqual(report.rows.map(r => r.marks), [{},{},{},{q1:0}]);
  assert.equal(bySap(report,"004").feedback, "Q1 — Retry");
  assert.deepEqual(report.roster[0], {sap:"001", name:""});
  assert.doesNotMatch(JSON.stringify(report), /private/);
});

test("Open enrolment never invents a restricted roster from observed students", () => {
  const report = normalizeAssessment("exam", paper, {...key,rosterOpen:true},
    [{sapId:"123", status:"submitted", graded:true, score:null, marks:{q1:1}}]);
  assert.deepEqual(report.roster, []);
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].status, "submitted");
  assert.deepEqual(report.rows[0].marks, {});
});

test("Shared section marks are distinct from individual totals, zero marks and personal comments", () => {
  const other = {...sub, id:"sectionB", members:["003"]};
  const report = assignment([sub,other], [], [evaluation, {...evaluation, id:other.id}]);
  const [a,b,c] = report.rows;
  assert.equal(a.group, b.group);
  assert.notEqual(a.group, c.group);
  assert.deepEqual(a.marks, evaluation.marks);
  assert.deepEqual(b.marks, a.marks);
  assert.equal(a.score, 5);
  assert.equal(b.score, 0);
  assert.equal(c.status, "submitted"); // New group member has no personal grade.
  assert.equal(c.score, null);
  assert.deepEqual(c.marks, {});
  assert.equal(a.feedback, "Sound approach\nQ2 — Check units.\nStrong");
  assert.equal(b.feedback, "Sound approach\nQ2 — Check units.\nNeeds revision");
  assert.doesNotMatch(JSON.stringify(report), /private/);
});

test("Fixed group membership alone does not establish participation", () => {
  const draft = {...sub,status:"draft",memberNames:{"002":"Student B"}};
  const c = {sapId:"003", name:"C", email:"private email"};
  const report = assignment([draft], [c], [], 101);
  assert.deepEqual(report.rows.map(r => r.status), ["absent","started","joined","absent"]);
  assert.equal(bySap(report,"003").name, "C");
  assert.doesNotMatch(JSON.stringify(report), /private/);
  assert.equal(bySap(assignment([{...draft,confirmed:false}]),"002").status, "joined");
});

test("Individual work and deadline extensions preserve legitimate evaluations and omit stale ones", () => {
  const draft = {...sub, kind:"individual", members:["001"], status:"draft", submittedAt:null};
  const get = (change, now) => bySap(assignment([{...draft,...change}], [], [evaluation], now), "001");
  assert.equal(get({}, 50).status, "started");
  assert.equal(get({}, 50).score, null);
  assert.equal(get({}, 101).status, "graded");
  assert.equal(get({}, 101).submitted, false);
  assert.equal(get({}, 101).group, "");
  assert.equal(get({extensionUntil:ts(120)}, 101).status, "started");
  assert.equal(get({lastEditAt:ts(55)}, 101).score, null);
  const resubmitted = get({status:"submitted",submittedAt:ts(60)}, 101);
  assert.equal(resubmitted.status, "submitted");
  assert.equal(resubmitted.score, null);
  assert.equal(resubmitted.feedback, "");
});

test("Conflicts in identity or marking scheme stop the report before misattribution", () => {
  assert.throws(() => assignment([sub, {...sub,id:"other"}]), /same SAP ID/);
  assert.throws(() => assignment([sub], [], [{...evaluation,maxScore:7}]), /maximum/);
  assert.throws(() => assignment([sub], [], [{...evaluation,marks:{removed:3}}]), /section/);
  assert.throws(() => normalizeAssessment("exam", {...paper,questions:[paper.questions[0],paper.questions[0]]}, key, []), /question IDs/);
  assert.throws(() => normalizeAssessment("exam", paper, key,[{sapId:""}]), /identifier/);
});
