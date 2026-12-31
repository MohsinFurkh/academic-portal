// Full reporting workflow using only synthetic records and a loopback emulator.
import assert from "node:assert/strict";
import {createHarness} from "./faculty-browser.mjs";
import {writeFileSync,readFileSync,mkdtempSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";

const {browser,view,errors,run,faculty} = await createHarness();
const out = mkdtempSync(join(tmpdir(),"portal-tests-"));
const capture = process.env.PORTAL_CAPTURE;
const path = "faculty/index.html";
const quiz = {format:"academic-quiz/v1",id:"a".repeat(24),title:"Logic checkpoint",active:false,
  exportedAt:Date.now(),marksPerQuestion:1,negativeMarks:0.25,topics:["Implication","Sets"],rows:[
    {sap:"001",name:"Student One",status:"graded",score:0.75,marks:[1,-0.25]},
    {sap:"002",name:"Student Two",status:"graded",score:2,marks:[1,1]},
    {sap:"003",name:"Student Three",status:"joined",score:null,marks:[]},
    {sap:"004",name:"",status:"absent",score:null,marks:[]},
  ]};
let page;
const wait = (fn,...args)=>page.waitForFunction(fn,{polling:65},...args);
const ready = ()=>wait(()=>document.querySelector("#work[aria-busy=false]") && !document.querySelector("#work").hidden);
const text = s=>page.$eval(s,e=>e.textContent);
const click = async s=>{await page.$eval(s,e=>e.click());await ready();};
const enter = async (s,v)=>page.$eval(s,(e,v)=>{e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));},v);
const btn = async name=>{
  await page.evaluate(name=>{
    const b=[...document.querySelectorAll("#pane button")].find(b=>b.textContent===name);
    if (!b) throw Error("Missing button "+name);
    b.click();
  },name);await ready();
};
const section = name=>click('[data-section="'+name+'"]');
const shot = async name=>{
  if (!capture) return;
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await page.screenshot({path:join(capture,name+".png"),fullPage:true});
};
const file = async (id,name,contents)=>{
  writeFileSync(join(out,name),contents);
  const f=await page.$("#"+id);
  await f.uploadFile(join(out,name));
  await ready();
};
const fits = async name=>{
  const [width,inner]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
  assert.ok(width<=inner+1,name+" overflows "+inner+" at "+width);
};
async function seed() {
  // Only students can create attempts and submissions. Prepare empty synthetic
  // documents through the disposable emulator's fixture API before filling
  // them via the normal faculty update rules. Never change production rules.
  const fixtureURL = "http://127.0.0.1:18161/v1/projects/demo-portal-phase1/databases/(default)/documents/";
  for (const id of ["assignSubs/"+run,...["001","002","003","004"].map(s=>"examAttempts/"+run+s)]) {
    const response=await fetch(fixtureURL+id,{method:"PATCH",redirect:"error",
      headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:'{"fields":{}}'});
    assert.equal(response.status,200);
  }
  await page.evaluate(async run=>{
    const {F,db}=window.test;
    const batch=F.writeBatch(db);
    const write=(path,data)=>batch.set(F.doc(db,path),data);
    const questions=[{id:"a",question:"Truth tables",marks:4},{id:"b",question:"Translate a statement",marks:6}];
    const paper={createdAt:F.Timestamp.now(),questions,active:false};
    write("exams/"+run,{...paper,title:"Mathematical logic",closedAt:F.Timestamp.now()});
    write("examKeys/"+run,{roster:["001","002","003","004","005"]});
    for(const [index,score] of [8,5,0,null].entries()) {
      const sapId="00"+(index+1), a=[3,2,0,null][index];
      write("examAttempts/"+run+sapId,{examId:run,sapId,status:"submitted",score,name:"Example "+sapId,
        graded:score!==null,marks:a===null?{}:{a,b:score-a},feedback:{a:"=private record",b:"Write both steps."}});
    }
    write("assignments/"+run,{...paper,title:"Proof portfolio"});
    write("assignmentKeys/"+run,{roster:["001","002"]});
    write("assignSubs/"+run,{aid:run,status:"submitted",kind:"group",confirmed:true,members:["001","002"],memberNames:{"001":"Example 001","002":"Example 002"}});
    write("assignEvals/"+run,{aid:run,marks:{a:4,b:4},groupScore:8,overall:"=unsafe",members:{"001":{score:8},"002":{score:6.5,comment:"See proof notes"}}});
    await batch.commit();
  },run);
}
async function term() {
  return page.evaluate(async ()=>{
    const {db,user,F}=window.test;
    const snap=await F.getDocsFromServer(F.collection(db,"facultyWorkspaces",user.uid,"terms"));
    return snap.docs.map(d=>d.data()).find(w=>w.course==="math" && w.term.includes("January"));
  });
}
try {
  page=await view("faculty",path,{signedIn:false,width:1366});
  await page.waitForSelector("#enter:enabled");
  await shot("signin");
  assert.equal(await page.$eval("#work",e=>e.hidden),true);
  await seed();
  await enter("#email",faculty);
  await enter("#password","invalid");
  await page.click("#enter");
  await wait(()=>document.querySelector("#gateStatus").textContent.includes("failed"));
  await enter("#password","test-password");
  await page.click("#enter");
  await ready();
  await page.waitForSelector(".metric");
  assert.equal(await text("#courseName"),"Discrete Mathematics");
  await section("teaching");
  await click(".check input");
  await btn("Save coverage");
  assert.equal((await term()).covered.length,1);
  await section("roster");
  await enter("#rosterText","001,A,B1\n001,B,B2");
  await btn("Save roster");
  assert.match(await text("#status"),/Duplicate/);
  assert.equal((await term()).roster.length,0);
  await file("rosterFile","list.csv","SAP ID,Name,Batch\n001,Student One,B1\n002,Student Two,B2\n003,Student Three,B1\n004,Student Four,B2");
  await wait(()=>document.querySelector("#rosterText").value.includes("Student Four"));
  await btn("Save roster");
  assert.equal((await term()).roster.length,4);
  console.log("PASS sign-in, teaching plan, duplicate rejection and roster import");
  await section("assessments");
  for(const kind of ["exam","assignment"]) {
    await page.select("#assessmentPicker",kind+":"+run);
    await btn("Link assessment");
    assert.ok((await term()).links.includes(kind+":"+run));
  }
  await file("quizFile","invalid.json","{}");
  await btn("Import quiz");
  assert.equal((await term()).links.length,2);
  await file("quizFile","quiz.json",JSON.stringify(quiz));
  await btn("Import quiz");
  assert.equal((await term()).links.length,3);
  assert.doesNotMatch(JSON.stringify(await term()),/Logic checkpoint|unsafe|private record|0\.75/);
  await shot("centre");
  await section("evaluation");
  assert.match(await text("#pane"),/Student Four/);
  await section("attendance");
  assert.match(await text("#pane"),/missing from course/);
  await page.select("#attendanceStatus","joined");
  assert.match(await text("#pane"),/Student Three/);
  console.log("PASS live source links, local-only quiz results, grading queue and attendance mismatch");
  await section("analytics");
  await page.select("#source","assignment:"+run);
  await btn("Edit mapping");
  assert.equal(await page.$eval("#mapAssessment",s=>s.value),"assignment:"+run);
  await page.select("#mapAssessment","exam:"+run);
  await enter("#threshold","60");
  await enter("#weights","CO1,PO1,3\nCO2,PO1,1");
  for(const kind of ["exam","assignment","quiz"]) {
    const key=kind+":"+(kind==="quiz"?quiz.id:run);
    await page.select("#mapAssessment",key);
    for(const i of [1,2]) {
      await enter('[aria-label="Question '+i+' course outcome"]',"CO"+i);
      await enter('[aria-label="Question '+i+' topic"]',i===1?"Implication":"Sets");
      await page.select('[aria-label="Question '+i+' Bloom’s level"]',i===1?"Apply":"Analyse");
    }
    await btn("Save mapping");
    assert.match(await text("#status"),/saved/);
  }
  const current=await term();
  assert.equal(current.threshold,60);
  assert.equal(current.mappings["quiz:"+quiz.id]["1"].bloom,"Apply");
  assert.equal(current.poWeights.length,2);
  await section("overview");
  await shot("overview");
  await section("analytics");
  await page.select("#source","");
  await shot("analytics");
  assert.match(await text("#pane"),/Course outcomes/);
  await section("reports");
  await page.select("#reportType","students");
  const rows=()=>page.$$eval("#pane tbody tr",list=>list.map(tr=>Array.from(tr.cells,c=>c.textContent)));
  const summary=await rows();
  assert.deepEqual(summary.find(row=>row[0]==="001").slice(-3),["16.75","22","76.136"]);
  assert.deepEqual(summary.find(row=>row[0]==="002").slice(-3),["13.5","22","61.364"]);
  assert.deepEqual(summary.find(row=>row[0]==="003").slice(-3),["0","10","0"]);
  assert.deepEqual(summary.find(row=>row[0]==="004").slice(-3),["—","—","—"]);
  await page.select("#batch","B1");
  assert.equal((await rows()).length,2);
  await click("#refresh");
  assert.equal(await page.$eval("#batch",e=>e.value),"B1");
  assert.equal((await rows()).length,2);
  await page.select("#batch","");
  await page.select("#source","assignment:"+run);
  await page.select("#reportType","questions");
  assert.equal((await rows())[0][7],"1");
  await page.select("#source","");
  await page.evaluate(()=>{
    const original=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){
      if (!this.download) return original.call(this);
      window.savedFile=fetch(this.href).then(r=>r.text());
    };
    window.print=()=>{window.didPrint=true;};
  });
  const types=await page.$$eval("#reportType option",os=>os.map(o=>o.value));
  for(const type of types) {
    await page.select("#reportType",type);
    assert.ok((await rows()).length,"Missing rows for "+type);
    await click("#download");
    const data=await page.evaluate(()=>window.savedFile);
    assert.ok(data.includes("Discrete Mathematics") && data.includes("January"),type);
    if(type==="marks"){
      assert.ok(data.includes("'=unsafe") && data.includes("See proof notes"));
      await btn("Print report");
      assert.ok(await page.evaluate(()=>window.didPrint));
      await page.emulateMediaType("print");
      assert.equal(await page.$eval("aside",e=>getComputedStyle(e).display),"none");
      await page.emulateMediaType(null);
    }
    if (capture)
      await page.pdf({path:join(capture,type+".pdf"),preferCSSPageSize:true});
  }
  console.log("PASS threshold, CO and Bloom mapping, group deduplication, negative penalties, "+types.length+" report downloads and print controls");
  for (const width of [320,390,768,1366]) {
    await page.setViewport({width,height:900});
    for (const name of ["overview","teaching","roster","notices","assessments","evaluation","attendance","mapping","analytics","reports"]) {
      await section(name);
      if (name==="notices") await page.waitForSelector("#noticeText");
      await fits(name);
      assert.ok(await page.$eval("#course",s=>s.getBoundingClientRect().height<60),"Oversized course selector");
      assert.equal(await page.$$eval("#pane .btn--primary",list=>list.some(b=>{
        const style=getComputedStyle(b);
        return style.color===style.backgroundColor || style.backgroundColor==="rgba(0, 0, 0, 0)";
      })),false,"Primary button has no contrast on "+name);
      if(width===390 && name==="analytics") await shot("mobile");
    }
  }
  console.log("PASS 40 signed-in layouts");
  await section("notices");
  await page.waitForSelector("#noticeText");
  const message="Room 204 — bring a notebook. <strong>Literal text</strong>";
  await enter("#noticeText",message);
  await btn("Publish announcement");
  await page.waitForSelector("#noticeText");
  assert.match(await text("#status"),/published/);
  const guide=await view("guest","Discrete Mathematics/index.html");
  const checkNotice=async value=>{
    await guide.click('[aria-controls="course-announcement"]');
    await guide.waitForFunction(v=>document.getElementById("course-announcement").textContent.includes(v),{},value);
  };
  await checkNotice(message);
  assert.equal(await guide.$("#course-announcement p strong"),null);
  await btn("Withdraw");
  await guide.reload();
  await checkNotice("No announcement");
  await guide.close();
  console.log("PASS publish, view as guest with literal text, and withdraw");
  // An instructor unlinks a quiz from another tab. A refresh must drop the
  // local snapshot and its marks too, even though the tab still has the file.
  const manager=await view("faculty",path);
  await manager.waitForSelector(".metric");
  await manager.click('[data-section="assessments"]');
  await manager.evaluate(()=>[...document.querySelectorAll("#pane .line")].find(el=>el.textContent.includes("Reimport")).querySelector("button").click());
  await manager.waitForFunction(()=>document.querySelector("#status").textContent.includes("unlinked"));
  await manager.close();
  await section("assessments");
  await click("#refresh");
  assert.doesNotMatch(await text("#pane"),/Logic checkpoint/);
  await file("quizFile","quiz.json",JSON.stringify(quiz));
  await btn("Import quiz");
  await page.select("#course","ml");await ready();
  await section("overview");
  assert.equal(await page.$eval(".metric strong",el=>el.textContent),"0");
  await page.select("#course","math");await ready();
  const originalTerm=await page.$eval("#term",s=>s.value);
  await page.evaluate(()=>{window.prompt=()=>"Spring "+new Date().getTime();});
  await click("#newTerm");
  assert.equal(await page.$eval(".metric strong",el=>el.textContent),"0");
  await page.reload();
  await ready();
  await page.waitForSelector(".metric");
  assert.match(await page.$eval("#term",s=>s.selectedOptions[0].text),/^Spring /);
  await page.select("#term",originalTerm);await ready();
  await section("reports");
  assert.match(await text("#pane"),/Combined results are paused/);
  await page.select("#source","exam:"+run);
  assert.equal((await rows()).length,5);
  await section("roster");
  const other=await view("faculty",path);
  await other.waitForSelector(".metric");
  await other.click('[data-section="roster"]');
  await other.$eval("#rosterText",e=>{e.value+="\n006,Added elsewhere,B2";});
  await other.evaluate(()=>[...document.querySelectorAll("#pane button")].find(b=>b.textContent==="Save roster").click());
  await other.waitForFunction(()=>document.querySelector("#status").textContent.includes("saved"));
  await btn("Save roster");
  assert.match(await text("#status"),/another tab/);
  await other.close();
  await page.click("#logout");
  await page.waitForSelector("#gate",{visible:true});
  assert.equal(await text("#pane"),"");
  assert.equal(await text("#account"),"");
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("portal-faculty-term")),null);
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes("Student One")));
  console.log("PASS semester and course isolation, missing quiz protection, concurrent edits and sign-out");
  assert.deepEqual(errors,[]);
} catch(e) {
  if (page) console.log((await page.evaluate(()=>document.body.innerText)).slice(0,800));
  throw e;
} finally {
  await browser.close();
}
