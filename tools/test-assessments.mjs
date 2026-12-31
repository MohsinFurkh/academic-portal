// Browser integration tests for a disposable, local Firestore emulator.
// No production configuration is loaded. See README for prerequisites.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = fileURLToPath(new URL("../", import.meta.url));
const sdkPath = process.env.PORTAL_SDK_DIR;
assert(sdkPath, "Set PORTAL_SDK_DIR to the folder containing the two Firebase 10.12.0 modules");
const sdk = "https://www.gstatic.com/firebasejs/10.12.0/";
const origin = "http://127.0.0.1:18161";
const portal = origin + "/academic-portal/";
const projectId = "demo-portal-phase1";
const faculty = readFileSync(resolve(root, "firestore.rules"), "utf8").match(/in \['([^']+@[^']+)'\]/)[1];
const sdkFiles = new Map(["firebase-app.js", "firebase-firestore.js"].map(name =>
  [sdk + name, readFileSync(resolve(sdkPath, name))]));
const run = "test" + Date.now();
const errors = [];
const rejectOneSubmission = new WeakSet();
const browser = await puppeteer.launch({headless:true, executablePath:process.env.CHROME_BIN,
  pipe:true, args:["--disable-background-networking","--disable-sync"]});

// Use the portal's real Firestore SDK and rules, with synthetic emulator identities.
// Stub only the authentication boundary. Even an accidental external request is blocked.
function config(role) {
  const admin = role === "faculty";
  const anon = role === "student" || role === "replacement";
  const user = {uid: run + role};
  if (!anon) user.email = admin ? faculty : role + "@example.test";
  const token = {sub:user.uid, firebase:{sign_in_provider:anon ? "anonymous" : "password"}};
  if (user.email) token.email = user.email;
  return `
    import {initializeApp} from "${sdk}firebase-app.js";
    import * as F from "${sdk}firebase-firestore.js";
    export const db = F.initializeFirestore(initializeApp({projectId:"${projectId}"}),{experimentalForceLongPolling:true});
    F.connectFirestoreEmulator(db,"127.0.0.1",18161,{mockUserToken:${JSON.stringify(token)}});
    const user = ${JSON.stringify(user)};
    window.test = {db, F, user};
    export const ensureAuth = async()=>user, isAdminUser=()=>${admin};
    export const onUser = fn=>setTimeout(()=>fn(user),0), onAdminChange=onUser;
    export const signInAdmin=ensureAuth, signOutAdmin=()=>{}, signIn=ensureAuth, register=ensureAuth,
      logOut=()=>{}, resetPassword=()=>{}, authMessage=e=>e.message;
  `;
}

async function view(role, path) {
  // Separate devices have independent browser storage, HTTP connection
  // pools and module caches, even when they open the exact same URL.
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  // Keep a second simulated student's proctoring session focused, just as
  // on separate classroom computers. Chrome suppresses background dialogs.
  await page.emulateFocusedPage(true);
  if (role === "faculty") await page.evaluateOnNewDocument(()=>{window.confirm=()=>true;});
  await page.setViewport({width:1300,height:920});
  page.on("pageerror", e=>{ errors.push(e.message); console.error(e); });
  page.on("console", msg=>{
    if (["warn","error"].includes(msg.type())) console.log(role, msg.text().slice(0,300));
  });
  page.on("dialog", d=>d.accept());
  await page.setRequestInterception(true);
  page.on("request", req=>{
    const url = req.url();
    if (sdkFiles.has(url)) return req.respond({contentType:"application/javascript",
      headers:{"Access-Control-Allow-Origin":"*"},body:sdkFiles.get(url)});
    if (url===origin+"/favicon.ico") return req.respond({status:204});
    if (url.startsWith(portal)) {
      const file = url.slice(portal.length).split(/[?#]/)[0];
      if (["assets/firebase-config.js", "assignment/firebase.js"].includes(file))
        return req.respond({contentType:"application/javascript",body:config(role)});
      if (file !== "assets/assessment-lock.js" && !/^(exam|assignment|quiz)\/[\w-]+\.(css|html|js)$/.test(file)) return req.abort();
      const type = {".css":"text/css",".html":"text/html",".js":"application/javascript"}[extname(file)];
      return req.respond({contentType:type+"; charset=utf-8",body:readFileSync(resolve(root,file))});
    }
    // Reproduce a failed final assignment commit without changing real
    // account permissions or disabling any of the student's other reads.
    if (rejectOneSubmission.has(page) && url.startsWith(origin+"/v1/") &&
        url.includes(":commit") && req.postData()?.includes("submittedBy")) {
      rejectOneSubmission.delete(page);
      return req.respond({status:403,contentType:"application/json",body:JSON.stringify({
        error:{code:403,status:"PERMISSION_DENIED",message:"Synthetic one-time rejection"},
      })});
    }
    if (url.startsWith(origin+"/google.firestore.v1.Firestore/") || url.startsWith(origin+"/v1/")) return req.continue();
    return req.abort();
  });
  await page.goto(portal+path,{waitUntil:"domcontentloaded"});
  return page;
}

const click = (page,selector)=>page.$eval(selector,el=>{if(el.disabled)throw Error(el.id+" disabled");el.click();});
const visible = (p,s)=>p.waitForSelector(s,{visible:true});
const text = (p,s)=>p.$eval(s,el=>el.textContent.trim());
async function checkStudyGate(page, active) {
  await page.waitForFunction(async expected => {
    const key = "portal-study:assessment:/academic-portal/";
    return (await navigator.locks.query()).held.some(lock => lock.name === key) === expected;
  }, {}, active);
  assert.equal(await page.$('script[src*="companion"]'),null);
}
async function read(page, path) {
  return page.evaluate(async path=>{
    const {F,db}=window.test;
    return (await F.getDocFromServer(F.doc(db,path))).data();
  },path);
}
async function enter(page, id, sapId) {
  await page.bringToFront();
  await page.waitForSelector('#examSelect option[value="'+id+'"]');
  await page.select("#examSelect",id);
  for (const [name,value] of Object.entries({name:"Test Student",sapId,mobile:"9999999999",email:"student@stu.upes.ac.in"})) {
    await page.type("#"+name,value);
  }
  await page.click("#startBtn");
  await visible(page,"#readyView");
  await page.click("#agree");
  await page.click("#beginBtn");
  await visible(page,".ed-body");
}
async function checkExam() {
  const admin = await view("faculty","exam/admin.html");
  await visible(admin,".f-q");
  for (const [selector,value] of [["#title",run],["#roster","111 222 333 777"],[".f-q","Explain a tree."],[".f-model","Faculty rubric"]])
    await admin.type(selector,value);
  await admin.$eval("#readingMinutes",e=>e.value="0");
  await admin.click("#saveExamBtn");
  await admin.waitForFunction(name=>document.querySelector("#monitorExam").value.startsWith(name),{},run);
  await admin.waitForFunction(()=>document.querySelector("#closeExamBtn").textContent==="Publish draft");
  const id = await admin.$eval("#monitorExam",e=>e.value);
  assert(id);
  const student = await view("student","exam/index.html");
  await student.waitForFunction(()=>document.querySelector("#examSelect").innerText.includes("No active tests") ||
    document.querySelector("#examSelect option[value]:not([value=''])"));
  assert.equal(await student.$('#examSelect option[value="'+id+'"]'),null);
  for (const path of ["exams/"+id,"examKeys/"+id]) {
    const code = await student.evaluate(async path=>{
      const {F,db}=window.test;
      try {await F.getDocFromServer(F.doc(db,path));return "read";}catch(e){return e.code;}
    },path);
    assert.equal(code,"permission-denied",path);
  }
  await admin.bringToFront();
  await click(admin,"#closeExamBtn");
  await admin.waitForFunction(()=>document.querySelector("#closeExamBtn").textContent==="Close test");
  assert.equal((await read(admin,"exams/"+id)).active,true);
  assert.equal((await read(admin,"examKeys/"+id)).rubric["1"],"Faculty rubric");
  await student.reload();
  await enter(student,id,"111");
  await checkStudyGate(student,true);
  await student.type(".ed-body","A connected acyclic graph");
  await student.waitForFunction(()=>document.querySelector("#savedChip").textContent.startsWith("Saved "));
  await student.click('[data-act="symbol"]');
  await visible(student,".s-close");
  await admin.waitForSelector('[data-act="submit"]');
  await click(admin,'[data-act="submit"]');
  await visible(student,"#resultView");
  await checkStudyGate(student,false);
  assert.equal(await student.$("body > .modal:not(.hidden)"),null);
  assert.match(await text(student,"#resultMeta"),/instructor closed/);
  assert.equal(await text(student,"#rWords"),"4");
  await admin.bringToFront();
  await admin.waitForSelector('[data-act="eval"]');
  await click(admin,'[data-act="eval"]');
  await visible(admin,".ev-mark");
  assert.match(await text(admin,".paper-ans"),/connected acyclic/);
  await admin.$eval(".ev-mark",e=>e.value="4");
  await click(admin,"#evalSave");
  await admin.waitForFunction(()=>document.querySelector("#sGraded").textContent==="1");
  assert.equal((await read(admin,"examAttempts/"+id+"__111")).score,4);
  console.log("PASS draft visibility, in-place publishing, autosave, force-submit and faculty grading");
  await student.close();
  await checkExpiryAndReopen(admin,id);
  const writer = await view("student","exam/index.html");
  await enter(writer,id,"222");
  await writer.type(".ed-body","Saved before closure");
  await writer.waitForFunction(()=>document.querySelector("#savedChip").textContent.startsWith("Saved "));
  await admin.evaluate(()=>{window.prompt=()=>"3";});
  const grant = '[data-act="resume"][data-id="'+id+'__222"]';
  await admin.waitForSelector(grant);
  await click(admin,grant);
  await visible(writer,"#extraChip");
  assert.match(await text(writer,"#extraChip"),/3 min/);
  await writer.reload();
  await enterResume(writer,id,"222");
  assert.match(await text(writer,".ed-body"),/Saved before closure/);
  const resumed=await read(admin,"examAttempts/"+id+"__222");
  assert.equal(resumed.resumeAllowed,false);
  assert.equal(resumed.extraMinutes,3);
  // Leave the third student at the reading screen before the teacher closes entry.
  const late = await view("student","exam/index.html");
  await late.waitForSelector('#examSelect option[value="'+id+'"]');
  await late.select("#examSelect",id);
  await late.evaluate(()=>{
    for (const [name,value] of Object.entries({name:"Late Student",sapId:"333",mobile:"9999999999",email:"third@stu.upes.ac.in"}))
      document.getElementById(name).value=value;
    document.getElementById("startBtn").click();
  });
  await visible(late,"#readyView");
  await admin.bringToFront();
  await click(admin,"#closeExamBtn");
  await admin.waitForFunction(()=>document.querySelector("#closeExamBtn").textContent==="Closed");
  await late.bringToFront();
  await click(late,"#agree");
  await click(late,"#beginBtn");
  await visible(late,"#loginMsg .notice");
  assert.equal(await read(admin,"examAttempts/"+id+"__333"),undefined);
  await late.close();
  await writer.bringToFront();
  if (await writer.$("#proctorOverlay:not(.hidden)")) await writer.click("#resumeBtn");
  await writer.evaluate(()=>window.test.F.disableNetwork(window.test.db));
  await writer.click("#submitBtn");
  await visible(writer,"#rescueView");
  assert(await writer.$eval("#retryBtn",el=>el.disabled));
  assert.equal((await read(admin,"examAttempts/"+id+"__222")).status,"in-progress");
  assert(await writer.evaluate(()=>!window.dispatchEvent(new Event("beforeunload",{cancelable:true}))));
  await writer.evaluate(()=>window.test.F.enableNetwork(window.test.db));
  await visible(writer,"#resultView");
  assert(await writer.evaluate(()=>window.dispatchEvent(new Event("beforeunload",{cancelable:true}))));
  assert.equal(await admin.$('[data-act="resume"]:not([disabled])'),null);
  assert.equal((await read(admin,"examAttempts/"+id+"__222")).submitReason,"manual");
  console.log("PASS resume, denied late entry, offline backup, reconnect and finish after closure");
  await writer.close();
  return admin;
}
async function enterResume(page,id,sapId,target=".ed-body"){
  await page.waitForSelector('#examSelect option[value="'+id+'"]');
  await page.select("#examSelect",id);
  await page.evaluate(sapId=>{
    for(const [name,value] of Object.entries({name:"Test Student",sapId,mobile:"9999999999",email:"student@stu.upes.ac.in"}))
      document.getElementById(name).value=value;
  },sapId);
  await page.click("#startBtn");
  await visible(page,target);
}

async function checkExpiryAndReopen(admin,id) {
  const first=await view("student","exam/index.html");
  await enter(first,id,"777");
  await first.type(".ed-body","Answer before timeout");
  await first.waitForFunction(()=>document.querySelector("#savedChip").textContent.startsWith("Saved "));
  await first.close();

  // Simulate a student returning after 46 minutes of a 45-minute test,
  // without changing the machine clock or waiting through an actual test.
  const path="examAttempts/"+id+"__777";
  await admin.evaluate(async path=>{
    const {db,F}=window.test;
    await F.updateDoc(F.doc(db,path),{startedAt:F.Timestamp.fromMillis(Date.now()-46*60000)});
  },path);
  const expired=await view("student","exam/index.html");
  await enterResume(expired,id,"777","#resultView");
  assert.match(await text(expired,"#resultMeta"),/Time expired/);
  const ended=await read(admin,path);
  assert.equal(ended.submitReason,"time");
  assert.equal(ended.autoSubmitted,true);
  assert.match(ended.answers["1"],/Answer before timeout/);
  await expired.close();

  const button='[data-act="resume"][data-id="'+id+'__777"]';
  await admin.waitForFunction(s=>document.querySelector(s)?.innerText==="Reopen",{},button);
  await admin.evaluate(()=>{window.prompt=()=>"5";});
  await click(admin,button);
  await admin.waitForFunction(s=>document.querySelector(s)?.innerText==="Allow resume",{},button);
  const replacement=await view("replacement","exam/index.html");
  await enterResume(replacement,id,"777");
  assert.match(await text(replacement,".ed-body"),/Answer before timeout/);
  const rep=await read(admin,path);
  assert.equal(rep.uid,run+"replacement");
  assert.equal(rep.resumeAllowed,false);
  assert.equal(rep.extraMinutes,5);
  await replacement.click("#submitBtn");
  await visible(replacement,"#resultView");
  assert.equal((await read(admin,path)).submitReason,"manual");
  assert.equal((await read(admin,"examAttempts/"+id+"__111")).score,4);
  await replacement.close();
  console.log("PASS expired paper auto-submits, faculty reopens, one-time device transfer retains work and extra time");
}

async function checkAssignment(admin){
  const aid = run+"asg";
  await admin.evaluate(async ({aid,run})=>{
    const {db,F}=window.test;
    const batch=F.writeBatch(db);
    batch.set(F.doc(db,"assignments",aid),{title:"Sample work",course:"Sample",mode:"individual",active:true,listed:true,
      deadline:F.Timestamp.fromMillis(Date.now()+7200000),questions:[{id:"q1",question:"Write an answer.",marks:5}],emailDomains:["example.test"]});
    batch.set(F.doc(db,"assignmentKeys",aid),{roster:["444"]});
    await batch.commit();
  },{aid,run});
  const student=await assignmentStudent("author",aid,"444");
  await visible(student,'[data-act="edit"]');
  await student.click('[data-act="edit"]');
  await visible(student,'.ed-body[contenteditable="true"]');
  await checkStudyGate(student,true);
  await student.type('.ed-body',"Final answer before autosave");
  const sid=aid+"__444";
  const submit = async()=>{
    await student.click("#submitBtn");
    await visible(student,"#submitGo");
    for(const selector of ["#sc0","#sc1","#submitGo"]) await student.click(selector);
  };
  rejectOneSubmission.add(student);
  await submit();
  await student.waitForFunction(()=>document.querySelector("#saveState").textContent==="Save failed");
  assert.equal(await student.$("#wsBanner code"),null);
  assert.equal((await read(admin,"assignSubs/"+sid)).status,"draft");
  assert.match(await text(student,'.ed-body[contenteditable="true"]'),/Final answer before autosave/);
  await submit();
  await student.waitForFunction(()=>document.querySelector("#wsBanner").textContent.includes("Receipt"));
  const saved=await read(admin,"assignSubs/"+sid);
  assert.equal(saved.status,"submitted");
  assert.equal(saved.submittedBy,"444");
  assert(saved.submittedAt);
  assert.match(saved.answers.q1,/Final answer before autosave/);
  assert.equal(saved.wordCounts.q1,4);
  assert.equal(saved.revCount,1);
  assert.deepEqual(saved.locks,{});
  assert.equal(await admin.evaluate(async sid=>{
    const {db,F}=window.test;
    return (await F.getDocs(F.collection(db,"assignSubs",sid,"revs"))).size;
  },sid),1);
  const receipt=await text(student,"#wsBanner code");
  await student.reload();
  await visible(student,"#wsBanner code");
  assert.equal(await text(student,"#wsBanner code"),receipt);
  assert.equal(await student.$('.ed-body[contenteditable="true"]'),null);
  console.log("PASS assignment rejection, editable recovery, retry, one revision, confirmed receipt and read-only reload");
  await student.close();
}
async function assignmentStudent(role, aid, sap) {
  const page = await view(role,"assignment/index.html#a="+aid);
  await visible(page, "#profileView");
  for (const [selector,value] of [["#pfName","Student "+sap],["#pfSap",sap],["#pfMobile","9999999999"]]) {
    await page.type(selector,value);
  }
  await click(page,"#profileBtn");
  return page;
}

async function checkGroup(admin) {
  const aid = run+"team";
  await admin.evaluate(async aid=>{
    const {db,F}=window.test;
    const batch=F.writeBatch(db);
    batch.set(F.doc(db,"assignments",aid),{title:aid,course:"Sample",mode:"group",active:true,
      listed:true,createdAt:F.serverTimestamp(),groupFormation:"self",groupMin:2,groupMax:3,marksReleased:false,
      deadline:F.Timestamp.fromMillis(Date.now()+7200000),emailDomains:["example.test"],
      questions:[{id:"q1",question:"Write together.",marks:5}]});
    batch.set(F.doc(db,"assignmentKeys",aid),{roster:["555","666"]});
    await batch.commit();
  },aid);
  const first=await assignmentStudent("first",aid,"555");
  await visible(first,"#gName");
  await first.type("#gName","Test team");
  await first.click('[data-act="create"]');
  await visible(first,"#codeBox");
  const code=await text(first,"#codeBox");
  const sid=aid+"__g_"+code;
  const second=await assignmentStudent("second",aid,"666");
  await visible(second,"#gCode");
  await second.type("#gCode",code);
  await second.click('[data-act="find"]');
  await visible(second,'[data-act="join"]');
  await second.click('[data-act="join"]');
  await first.bringToFront();
  await visible(first,'[data-act="confirm"]:enabled');
  await first.click('[data-act="confirm"]');
  await visible(first,"#askYes");
  await first.click("#askYes");
  await visible(first,'[data-act="edit"]');
  await first.click('[data-act="edit"]');
  await visible(first,'.ed-body[contenteditable="true"]');
  await first.type(".ed-body","Our shared work");
  await second.bringToFront();
  await second.waitForFunction(()=>document.querySelector(".lockbar")?.innerText.includes("555"));
  await second.click("#submitBtn");
  assert.match(await text(second,"#toast"),/Done editing/);
  assert.equal((await read(admin,"assignSubs/"+sid)).status,"draft");
  await click(first,'[data-act="done"]');
  await visible(second,'[data-act="edit"]');
  await second.waitForFunction(()=>document.querySelector(".ed-body").innerText.includes("Our shared work"));
  await second.click("#submitBtn");
  await visible(second,"#submitGo");
  for (const s of ["#sc0","#sc1","#submitGo"]) await second.click(s);
  await visible(first,"#wsBanner code");
  await visible(second,"#wsBanner code");
  assert.equal(await text(second,"#wsBanner code"),await text(first,"#wsBanner code"));
  const saved=await read(admin,"assignSubs/"+sid);
  assert.equal(saved.submittedBy,"666");
  assert.match(saved.answers.q1,/Our shared work/);
  assert.deepEqual(saved.locks,{});
  console.log("PASS two accounts form a group, protect edits, submit together and see the same receipt");

  const marker=await view("faculty","assignment/admin.html");
  await marker.waitForSelector('#monitorSel option[value="'+aid+'"]');
  await marker.select("#monitorSel",aid);
  const evalButton='[data-act="eval"][data-id="'+sid+'"]';
  await visible(marker,evalButton);
  await click(marker,evalButton);
  await visible(marker,".ev-mark");
  const values=selector=>marker.$$eval(selector,els=>els.map(e=>Number(e.value)));
  assert.deepEqual(await values(".ev-factor"),[1,1]);
  await marker.type(".ev-mark","4");
  assert.deepEqual(await values(".ev-score"),[4,4]);
  await marker.$eval('.ev-score[data-m="666"]',el=>{el.value="3.5";el.dispatchEvent(new Event("input"));});
  await click(marker,"#evalSave");
  await marker.waitForFunction(()=>document.querySelector("#sGraded").textContent==="1");
  await marker.waitForSelector("#evalModal.hidden");
  await click(marker,evalButton);
  await visible(marker,".ev-mark");
  assert.deepEqual(await values(".ev-score"),[4,3.5]);
  await click(marker,"#evalCancel");
  assert.equal(await first.$("#gradeCard:not(.hidden)"),null);
  await click(marker,"#releaseBtn");
  await visible(first,"#gradeCard");
  await visible(second,"#gradeCard");
  assert.match(await text(first,"#gradeCard .stat .n"),/^4\s*\/\s*5/);
  assert.match(await text(second,"#gradeCard .stat .n"),/^3\.5\s*\/\s*5/);
  await click(marker,"#releaseBtn");
  await first.waitForSelector("#gradeCard.hidden");
  await second.waitForSelector("#gradeCard.hidden");
  assert.equal(await text(first,"#gradeCard"),"");
  assert.equal(await text(second,"#gradeCard"),"");
  console.log("PASS neutral grading, preserved manual mark, individual release and withdrawal without refresh");
  for(const page of [first,second,marker]) await page.close();
}
try {
  if (process.argv.includes("--assignment-only")) {
    await checkAssignment(await view("faculty","exam/admin.html"));
  } else {
    const admin=await checkExam();
    await checkAssignment(admin);
    await checkGroup(admin);
  }
  assert.deepEqual(errors,[]);
} catch (err) {
  for (const page of await browser.pages()) console.error(page.url(),(await page.evaluate(()=>document.body.innerText)).slice(-800));
  throw err;
} finally {
  await browser.close();
}
