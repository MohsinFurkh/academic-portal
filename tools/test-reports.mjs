// Run with node tools/test-reports.mjs. Synthetic snapshots, no SDK or network.
import test from "node:test";
import assert from "node:assert/strict";
import {analyze} from "../faculty/reports.mjs";
import {normalizeAssessment} from "../faculty/normalize.mjs";
import {parseQuiz} from "../faculty/quiz-import.mjs";

const assigned = (...saps) => saps.map(sap => ({sap, name:"Name " + sap}));
const roster = assigned("001","002","003","004").map((r, i) => ({...r, batch:i < 2 ? "A" : "B"}));
const questions = [{id:"q1", label:"First", max:3}, {id:"q2", label:"Second", max:4}];
const exam = (rows, other = {}) => ({key:"exam:1", kind:"exam", title:"Test 1", questions, rows, ...other});
const grade = (sap, q1, q2, extra = {}) => ({
  sap, status:"graded", score:q1 + q2, marks:{q1, q2}, feedback:"", group:"", ...extra,
});
const analyzeExam = (rows, options = {}) => analyze({assessments:[exam(rows)], ...options});
const mappings = {"exam:1":{
  q1:{co:"CO1", topic:"Proofs", bloom:"Apply"},
  q2:{co:"CO2", topic:"Sets", bloom:"Understand"},
}};

test("an empty gradebook retains students without inventing zeros or a pass policy", () => {
  const r = analyze({roster});
  assert.equal(r.threshold, null);
  assert.equal(r.students.length, 4);
  assert.deepEqual(r.batches.map(b => [b.batch,b.students,b.graded,b.percent]), [["A",2,0,null],["B",2,0,null]]);
  assert.deepEqual(r.records, []);
  assert.equal(r.students[0].earned, null);
  assert.equal(r.students[0].max, null);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(analyze().students, []);
});

test("restricted lists, transfers, absences and unlisted submissions reconcile by exact SAP ID", () => {
  const r = analyze({roster, assessments:[exam([
    {sap:"002", status:"joined", name:"Different"},
    {sap:"004", status:"started"},
    {sap:"910", status:"submitted", score:0},
    grade("1", 0, 0, {name:"Separate ID",feedback:"Check notation."}),
  ], {roster:assigned("001", "002", "910")})]});
  assert.deepEqual(r.records.map(row => [row.sap, row.status, row.rosterStatus, row.expected]), [
    ["001","absent","matched",true], ["002","joined","matched",true],
    ["003","not assigned","not on assessment roster",false],
    ["004","started","not on assessment roster",true],
    ["910","submitted","missing from course",true], ["1","graded","missing from course",true],
  ]);
  assert.equal(r.records[1].name, "Name 002");
  assert.equal(r.records.at(-1).feedback, "Check notation.");
  const pending = r.records.find(row => row.sap === "910");
  assert.equal(pending.score, null);
  assert.equal(pending.percent, null);
  assert.deepEqual(r.batches.map(b => [b.batch,b.expected,b.absent,b.joined,b.participated,b.submitted,b.pending,b.graded]), [
    ["A",2,1,1,0,0,0,0], ["B",1,0,0,1,0,0,0], ["",2,0,0,2,2,1,1],
  ]);
  assert.equal(r.batches[2].percent, 0);
  assert.equal(r.batches[2].max, 7);
});

test("open assessments use course enrolment, and filtering by batch scopes every calculation", () => {
  const rows = [grade("001", 1, 1), grade("002", 1, 2), grade("003", 3, 4), grade("999",1,2)];
  const r = analyzeExam(rows, {roster, batch:"B", mappings, threshold:70});
  assert.deepEqual(r.records.map(v => v.status), ["graded", "absent"]);
  assert.deepEqual(r.students.map(v => v.sap), ["003","004"]);
  assert.deepEqual(r.questions.map(q => [q.n, q.facility]), [[1,100],[1,100]]);
  assert.deepEqual(r.outcomes.map(o => o.n), [1,1]);
  assert.equal(r.remedial.length, 0);
  assert.equal(r.batches.length, 1);
  assert.equal(r.batches[0].percent, 100);
  assert.equal(r.batches[0].expected, 2);
});

test("item facility and corrected item–rest Pearson r ignore manual totals", () => {
  const rows = [grade("A",0,1), grade("B",1,3), grade("C",2,2), grade("D",3,4, {score:0})];
  const r = analyzeExam(rows, {mappings});
  assert.deepEqual(r.questions.map(q => [q.facility,q.difficulty,q.discrimination,q.pairs,q.reason]), [
    [50,50,0.8,4,""], [62.5,37.5,0.8,4,""],
  ]);
  assert.equal(r.questions[0].bloom, "Apply");
  assert.equal(r.students.at(-1).percent, 0);
  assert.equal(r.students.at(-1).outcomes[0].percent, 100);
});

test("item analysis omits missing marks, excludes incomplete papers from r and retains explicitly saved zeros", () => {
  const rows = [grade("A",0,1), grade("B",1,2), grade("C",0,3,{marks:{q2:3},score:3}),
    {sap:"D",status:"submitted", marks:{q1:0}, score:0}];
  const r = analyzeExam(rows, {mappings,threshold:50});
  assert.deepEqual(r.questions.map(q => [q.n,q.pairs,q.discrimination]), [[2,2,null],[3,2,null]]);
  assert.match(r.questions[0].reason, /Fewer than 3/);
  assert.equal(r.outcomes[0].max, 6);
  assert.equal(r.outcomes[0].earned, 1);
  assert.equal(r.outcomes[0].met, 0);
  assert.equal(r.outcomes[1].met, 2);
  assert.equal(r.students[2].outcomes.length, 1);
  assert.equal(r.students[3].percent, null);
  assert.equal(r.students[3].outcomes.length, 0);
  assert.match(r.warnings.join(" "), /missing/);
});

test("undefined discrimination has an explicit reason rather than a false zero", () => {
  const flat = analyzeExam([grade("A",1,1),grade("B",1,2),grade("C",1,3)]).questions;
  assert.match(flat[0].reason, /Identical item/);
  assert.match(flat[1].reason, /other items/);
  assert.equal(flat[1].discrimination, null);
  const decimal = analyze({assessments:[exam([grade("A",0,0.1),grade("B",500,0.1),grade("C",1000,0.1)],
    {questions:[{id:"q1",max:1000},{id:"q2",max:1}]})]});
  assert.match(decimal.questions[0].reason, /Identical scores on the other items/);
  assert.equal(decimal.questions[0].discrimination, null);
  const empty = analyzeExam([], {mappings,threshold:60});
  assert.equal(empty.outcomes[0].attainment, null);
  assert.equal(empty.outcomes[0].percent, null);
  assert.equal(empty.questions[0].facility, null);
  assert.equal(empty.questions[0].difficulty, null);
  assert.equal(empty.remedial.length, 0);
  const single = analyze({assessments:[exam([grade("A",0,0)], {questions:questions.slice(0,1)})]});
  assert.match(single.questions[0].reason, /No other/);
  const zero = analyze({assessments:[exam([grade("A",0,0)], {questions:[{id:"q1", max:0}]})]});
  assert.equal(zero.students[0].percent, null);
  assert.equal(zero.questions[0].facility, null);
  assert.equal(zero.records[0].score, 0);
  assert.equal(zero.records[0].max, 0);
});

test("quiz penalties and supplied topics survive, joined-only students are excluded from grading", () => {
  const r = analyze({assessments:[exam([grade("A",-0.25,0), {sap:"B",status:"joined"}],
    {kind:"quiz", key:"quiz:1", questions:[{id:"q1",max:1,topic:"Counting"}, {id:"q2",max:1,topic:"Logic"}]})], threshold:0});
  assert.equal(r.batches[0].percent, -12.5);
  assert.equal(r.questions[0].facility, -25);
  assert.equal(r.questions[0].difficulty, 125);
  assert.equal(r.topics[0].attainment, 0);
  assert.equal(r.topics[1].attainment, 100);
  assert.deepEqual(r.remedial.map(t => t.topic), ["Counting"]);
  assert.equal(r.students[1].participated, 0);
  assert.equal(r.students[1].graded, 0);
});

test("group section marks count once per paper, shared CO evidence is identified and individual scores are preserved", () => {
  const rows = [grade("A",1,3,{group:"team1",score:6,feedback:"Individual A"}),
    grade("B",1,3,{group:"team1",score:2}), grade("C",2,2,{group:"team2"}), grade("D",3,1)];
  const r = analyze({assessments:[exam(rows,{kind:"assignment", key:"assignment:1"})],
    mappings:{"assignment:1":mappings["exam:1"]}, threshold:50});
  assert.deepEqual(r.records.map(row => row.score), [6,2,4,4]);
  assert.equal(r.records[0].feedback, "Individual A");
  assert.deepEqual(r.questions.map(q => [q.n,q.groups,q.discrimination]), [[3,2,-1],[3,2,-1]]);
  assert.deepEqual(r.outcomes.map(o => [o.n,o.groups,o.earned,o.max,o.met]), [[4,2,7,12,2],[4,2,9,16,3]]);
  assert.match(r.warnings.join(" "), /team/);
  assert.equal(r.students[0].outcomes[0].earned, 1);
  assert.equal(r.students[0].earned, 6);
});

test("grading a closed assignment draft does not imply a submission receipt", () => {
  const row = grade("001",1,1,{submitted:false});
  const r = analyze({assessments:[exam([row], {kind:"assignment"})]});
  const student = r.students[0];
  assert.equal(student.participated, 1);
  assert.equal(student.graded, 1);
  assert.equal(student.submitted, 0);
  assert.equal(student.pending, 0);
  assert.equal(student.earned, 2);
  assert.match(r.warnings.join(" "), /draft/);
});

test("student, batch, CO and topic percentages weight available marks across different assessments", () => {
  const a = exam([grade("001",3,0), grade("002",1,4)]);
  const b = exam([grade("001",7,0), {sap:"002",status:"started"}], {
    key:"exam:2", questions:[{id:"q1",max:7}],
  });
  const options = {assessments:[a,b], roster, mappings:{...mappings, "exam:2":mappings["exam:1"]}, threshold:60};
  const r = analyze(options);
  assert.deepEqual(r.students.map(s => [s.earned,s.max]), [[10,14],[5,7],[null,null],[null,null]]);
  assert.deepEqual(r.batches.map(s => [s.earned,s.max]), [[15,21],[null,null]]);
  assert.deepEqual(r.outcomes.map(o => [o.co,o.n,o.earned,o.max,o.met,o.attainment]), [
    ["CO1",2,11,13,1,50],["CO2",2,4,8,1,50],
  ]);
  assert.deepEqual(r.remedial.map(t => t.topic), ["Sets"]);
  assert.equal(r.students[0].outcomes[0].percent, 100);
  assert.equal(r.students[0].outcomes[0].met, true);
  assert.equal(r.students[1].topics[0].met, false);
  const noThreshold = analyze({...options, threshold:null});
  assert.equal(noThreshold.students[0].outcomes[0].met, null);
  assert.equal(noThreshold.outcomes[0].attainment, null);
  assert.equal(noThreshold.outcomes[0].met, null);
  assert.equal(noThreshold.outcomes[0].percent, r.outcomes[0].percent);
  assert.deepEqual(noThreshold.remedial, []);
});

test("weighted programme estimates never redistribute a missing outcome's weight", () => {
  const rows = [grade("A",3,2),grade("B",0,3)];
  const poWeights = [
    {po:"PO1",co:"CO1",weight:3}, {po:"PO1",co:"CO2",weight:1},
    {po:"PO2",co:"CO1",weight:1}, {po:"PO2",co:"CO3",weight:2},
  ];
  const r = analyzeExam(rows, {mappings, threshold:50, poWeights});
  assert.deepEqual(r.programs, [
    {po:"PO1",coCount:2,weight:4,percent:53.125,attainment:62.5,missing:""},
    {po:"PO2",coCount:2,weight:3,percent:null,attainment:null,missing:"CO3"},
  ]);
  const blank = analyzeExam(rows, {mappings, threshold:"", poWeights});
  assert.equal(blank.programs[0].percent, 53.125);
  assert.equal(blank.programs[0].attainment, null);
  const invalid = analyzeExam(rows, {mappings, threshold:110, poWeights:[...poWeights,poWeights[0]]});
  assert.equal(invalid.programs[0].percent, null);
  assert.equal(invalid.threshold, null);
  assert.equal(invalid.warnings.length, 2);
});

test("decimal marks at the exact target and unusual property names are unambiguous", () => {
  const q = [{id:"__proto__",max:0.1},{id:"constructor",max:0.2}];
  const tag = {co:"__proto__",topic:"toString"};
  const row = {sap:"__proto__",status:"graded",marks:{["__proto__"]:0.1,constructor:0.2},score:0.3};
  const input = {assessments:[exam([row],{questions:q})],threshold:100,
    mappings:{"exam:1":{["__proto__"]:tag,constructor:tag}}};
  const preserved = structuredClone(input);
  const r = analyze(input);
  assert.equal(r.students[0].percent, 100);
  assert.equal(r.outcomes[0].percent, 100);
  assert.equal(r.topics[0].met, 1);
  assert.deepEqual(input, preserved);
  assert.deepEqual(analyze(input), r);
});

test("duplicate, invalid and conflicting records are not counted as normal grades", () => {
  const rows = [grade("A",1,1),grade("A",2,2),grade("B",1,1,{score:null}),
    grade("C",3,3,{score:""}),grade("D",0,2,{score:NaN})];
  const paper = exam(rows);
  const r = analyze({assessments:[paper,paper]});
  assert.equal(r.records.length, 4);
  assert.equal(r.students[0].graded, 0);
  assert.equal(r.students[0].absent, 0);
  assert.equal(r.batches[0].pending, 3);
  assert.equal(r.batches[0].earned, null);
  assert.equal(r.questions[0].n, 0);
  assert.match(r.warnings.join(" "), /Duplicate/);
  const conflict = analyze({assessments:[exam([
    grade("A",1,1,{group:"team"}),grade("B",2,1,{group:"team"}),
  ], {kind:"assignment"})]});
  assert.equal(conflict.questions[0].n, 0);
  assert.equal(conflict.questions[1].n, 1);
  assert.match(conflict.warnings.join(" "), /Conflicting/);
});

test("three real adapters reconcile 180 synthetic students, 60 groups and 540 participation records", () => {
  const roster = Array.from({length:180}, (_,i) =>
    ({name:"Student " + i, sap:String(i+1).padStart(6,"0"), batch:"B" + (i % 3)}));
  const key = {roster:roster.map(r => r.sap)};
  const questions = ["1","2"].map(id => ({id,question:"Section " + id,marks:5}));
  const attempts = roster.filter((r,i) => i % 4 !== 0).map(({name,sap}) =>
    ({name,sapId:sap,status:"submitted",score:6,marks:{"1":1,"2":5},graded:true}));
  const test = normalizeAssessment("exam", {id:"exam",title:"Mathematics",questions}, key, attempts);
  const submissions = [], evaluations = [];
  for (let i = 0; i < roster.length; i += 3) {
    const students = roster.slice(i,i+3), id = "team" + i;
    submissions.push({id,kind:"group",members:students.map(s => s.sap),status:"submitted",submittedAt:100});
    evaluations.push({id,gradedAt:110,marks:{"1":5,"2":3},
      members:Object.fromEntries(students.map(({sap},j) => [sap,{score:7+j}]))});
  }
  const assignment = normalizeAssessment("assignment", {id:"assignment",title:"Project",questions},
    key, submissions, [], evaluations);
  const quiz = parseQuiz(JSON.stringify({format:"academic-quiz/v1",id:"123456789012345678901234",
    title:"Check 1",active:false,exportedAt:1,marksPerQuestion:1,negativeMarks:0.25,topics:["One","Two"],
    rows:roster.map(({name,sap},i) => i % 3 === 1 ? {name,sap,status:"joined",score:null,marks:[]} :
      {name,sap,status:"graded",score:0.75,marks:[1,-0.25]})}));
  const assessments = [test,assignment,quiz];
  const mappings = Object.fromEntries(assessments.map(a => [a.key,{"1":{co:"CO1"},"2":{co:"CO2"}}]));
  const report = analyze({assessments,roster,mappings,threshold:60,
    poWeights:[{co:"CO1",po:"PO1",weight:2},{co:"CO2",po:"PO1",weight:1}]});
  assert.equal(report.students.length, 180);
  assert.equal(report.records.length, 540);
  assert.deepEqual(report.questions.map(q => q.n), [135,135,60,60,120,120]);
  assert.deepEqual(report.batches.map(b => b.graded), [165,105,165]);
  assert.deepEqual(report.batches.map(b => b.earned), [45*6 + 60*7 + 60*.75,45*6 + 60*8,45*6 + 60*9 + 60*.75]);
  assert.deepEqual(report.outcomes.map(o => o.earned), [135*1 + 180*5 + 120,135*5 + 180*3 - 120*.25]);
  assert.deepEqual(report.outcomes.map(o => o.max), [135*5 + 180*5 + 120,135*5 + 180*5 + 120]);
  assert.deepEqual(report.topics.map(q => q.topic), ["One","Two"]);
});
