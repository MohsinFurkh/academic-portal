import assert from "node:assert/strict";
import test from "node:test";
import {csv,rosterFrom,policyFrom,termId,emptyTerm} from "../faculty/data.mjs";

test("paste or import a roster, preserving quoted names and leading zeros",()=>{
  const first={sap:"001",name:'Singh, "A"',batch:"B1"};
  const row=csv([Object.values(first)],false);
  assert.deepEqual(rosterFrom("\uFEFFSAP ID,Name,Batch\r\n"+row+"\r\n"),[first]);
  assert.deepEqual(rosterFrom("SAP ID\tName\tBatch\n012\tA\tB5\n"),[{sap:"012",name:"A",batch:"B5"}]);
  assert.deepEqual(rosterFrom("009,,"),[{sap:"009",name:"",batch:""}]);
  assert.deepEqual(rosterFrom(csv([["-002","Given\tName","B"]])),[{sap:"-002",name:"Given\tName",batch:"B"}]);
  assert.throws(()=>rosterFrom("001,A,B1\n001,B,B1"),/Duplicate/);
  for(const bad of ['001,"A,B','no fields','@s,A,B1',',A,B1','001,"name"unquoted,B1'])
    assert.throws(()=>rosterFrom(bad));
});
test("exports neutralise spreadsheet formulas but preserve negative numeric marks",()=>{
  for(const s of ['=SUM(A1)','\n@name','\t -1','\u200B+2','－1','＠f()','＝X','＋test'])
    assert.ok(csv([[s]]).startsWith('"\''),s);
  assert.equal(csv([[-0.25,0,null,'one, "two"']]),'-0.25,0,"","one, ""two"""');
});
test("outcome policy is optional, positive, and checked for duplicates",()=>{
  assert.deepEqual(policyFrom(" ",""),{threshold:null,poWeights:[]});
  assert.deepEqual(policyFrom("0","CO, PO, Weight\nCO1,PO2,1.5"),{threshold:0,poWeights:[{co:"CO1",po:"PO2",weight:1.5}]});
  for(const target of ["NaN","Infinity","-1","101"]) assert.throws(()=>policyFrom(target,""));
  for(const line of ["A,B,0","A,B,NaN","A,B,-2","A,B,1\nA,B,2","A,,1"]) assert.throws(()=>policyFrom("60",line));
});
test("semester paths stay distinct and never contain a path separator",()=>{
  assert.equal(termId("math"," JAN "),termId("math","jan"));
  assert.ok(!termId("ml","2027/1").includes("/"));
  assert.notEqual(termId("ml","2027/1"),termId("ml","2027%2F1"));
  assert.throws(()=>termId("math"," "));
  const a=emptyTerm({id:"math",period:"Spring"});
  assert.equal(a.threshold,null);
  assert.deepEqual(a.roster,[]);
});
