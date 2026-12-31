// Run against a disposable emulator with the local rules, as in README.md.
// Only mock identities and synthetic records are used.
import assert from "node:assert/strict";
import {createHarness} from "./faculty-browser.mjs";

const {browser, view, errors, run, portal, faculty} = await createHarness();
const ready = page => page.waitForFunction(() => !!window.test);
const gate = page => page.waitForFunction(() => window.test && !window.test.auth.currentUser &&
  document.querySelector("#app.hidden") && !document.querySelector("#gateView.hidden"));

async function permission(page, action, path, value, expected) {
  const actual = await page.evaluate(async (action, path, value) => {
    const {db,F} = window.test;
    try {
      if (action === "list") {
        await F.getDocsFromServer(F.collection(db,path));
      } else {
        const ref = F.doc(db,path);
        if (action === "get") {
          const snap = await F.getDocFromServer(ref);
          return snap.exists() ? "present" : "missing";
        } else if (action === "delete") await F.deleteDoc(ref);
        else {
          if (action === "publish") value.postedAt = F.serverTimestamp();
          await F.setDoc(ref, value);
        }
      }
      return "allowed";
    } catch (err) {return err.code || err.message;}
  }, action, path, value);
  assert.equal(actual, expected, action + " " + path);
}

async function rules(owner) {
  const readers = await Promise.all(["student","guest","colleague"].map(role =>
    view(role, "exam/admin.html?create=1", {signedIn:false})));
  await Promise.all(readers.map(ready));
  const terms = "facultyWorkspaces/" + run + "faculty/terms";
  const term = terms + "/" + run;
  const record = {course:run, term:"Synthetic term", roster:[{sap:"001",name:"Private",batch:"Test"}],
    covered:[], links:[], mappings:{}, threshold:null, poWeights:[], version:1};
  await permission(owner,"set",term,record,"allowed");
  await permission(owner,"get",term,null,"present");
  await permission(owner,"list",terms,null,"allowed");
  const next = {...record,version:2,threshold:60};
  for (const reader of readers) {
    await permission(reader,"get",term,null,"permission-denied");
    await permission(reader,"list",terms,null,"permission-denied");
    await permission(reader,"set",term,next,"permission-denied");
  }
  for (const invalid of [record, {...next,term:"Changed"}, {...next,threshold:101}, {...next,answers:[]}])
    await permission(owner,"set",term,invalid,"permission-denied");
  await permission(owner,"set",term,next,"allowed");
  await permission(owner,"delete",term,null,"permission-denied");
  console.log("PASS private term ownership, version checks and rejection of malformed records");

  const notice = "courseNotices/" + run;
  const message = {term:"Synthetic term", message:"Office hours have moved."};
  await permission(owner, "publish", notice, message, "allowed");
  for (const reader of readers.slice(0,2)) {
    await permission(reader,"get",notice,null,"present");
    await permission(reader,"list","courseNotices",null,"permission-denied");
    await permission(reader,"publish",notice,message,"permission-denied");
    await permission(reader,"delete",notice,null,"permission-denied");
  }
  for (const bad of [{...message,roster:record.roster},{...message,message:""},{...message,message:"x".repeat(1201)}])
    await permission(owner,"publish",notice,bad,"permission-denied");
  await permission(owner,"set",notice,{...message,postedAt:123},"permission-denied");
  const publicData = await readers[1].evaluate(async path => {
    const {db,F} = window.test;
    const data = (await F.getDocFromServer(F.doc(db,path))).data();
    return {keys:Object.keys(data).sort(), message:data.message};
  },notice);
  assert.deepEqual(publicData,{keys:["message","postedAt","term"],message:message.message});
  await permission(owner,"delete",notice,null,"allowed");
  await permission(readers[1],"get",notice,null,"missing");
  console.log("PASS public single-notice reads, restricted publishing, field limits and withdrawal");
  await Promise.all(readers.map(p => p.browserContext().close()));
}

async function deepLinks(kind) {
  const exam = kind === "exam";
  const selector = exam ? "#monitorExam" : "#monitorSel";
  const editor = kind + "/admin.html?";
  const page = await view("faculty", editor + "create=1", {signedIn:false});
  await gate(page);
  assert.equal(await page.$(".qbuild-row"), null);
  await page.evaluate(() => {
    localStorage.setItem("test-student-session","preserved");
    localStorage.setItem("test-assignment-session","preserved");
  });
  await page.type("#email",faculty);
  await page.type("#password","test-password");
  await page.click("#gateBtn");
  await page.waitForFunction(() => document.activeElement.id === "title");
  assert.equal(await page.$eval("#title", el => el.value), "");
  assert.equal(await page.$eval('a[href="../faculty/index.html"]', el => el.href), portal+"faculty/index.html");

  // Select the older item deliberately. Falling back to the newest monitor
  // would hide a broken link and could invite a mistaken faculty action.
  const target = run + kind;
  await page.evaluate(async ({kind,target}) => {
    const {db,F} = window.test;
    const batch = F.writeBatch(db);
    for (const [i,id] of [target,target+"newer"].entries()) {
      batch.set(F.doc(db,kind+"s",id),{
        title:id, active:false, createdAt:kind === "exam" ? Date.now()+i : F.Timestamp.fromMillis(Date.now()+i),
        draft:true, mode:"individual",
        deadline:F.Timestamp.fromMillis(Date.now()+60000), questions:[{id:"1",question:"A question",marks:3}],
      });
      batch.set(F.doc(db,kind+"Keys",id),{roster:["001"]});
    }
    await batch.commit();
  }, {kind,target});
  await page.goto(portal+editor+"assessment="+target);
  await page.waitForFunction((s,id) => document.activeElement === document.querySelector(s) &&
    document.querySelector(s).value === id, {}, selector, target);
  if (exam) await page.waitForFunction(() => document.querySelector("#closeExamBtn").innerText === "Publish draft");
  else await page.waitForFunction(id => document.querySelector("#monitorSub").innerText.includes(id),{},target);
  const choices = await page.$eval(selector, select => [...select.options].map(o => o.value));
  assert.ok(choices.includes(target+"newer") && choices.indexOf(target+"newer") < choices.indexOf(target));
  await page.goto(portal+editor+"assessment=missing-"+run);
  await page.waitForFunction(() => document.querySelector("#monitorMsg").textContent.includes("unavailable"));
  assert.equal(await page.$eval(selector, select => select.value), "");
  await Promise.all([page.waitForNavigation(), page.click("#signOutLink")]);
  await gate(page);
  assert.equal(await page.$(".qbuild-row"),null);
  assert.deepEqual(await page.evaluate(() => ["test-student-session","test-assignment-session"]
    .map(k => localStorage.getItem(k))), ["preserved","preserved"]);

  const student = await view("student", editor + "assessment=" + target);
  await gate(student);
  assert.equal(await student.$(".qbuild-row"), null);
  assert.equal(await student.$eval(selector, el => el.options.length), 0);
  // Exercise the persisted-page safeguard even in headless browsers that
  // disable the actual back-forward cache while request interception is on.
  await Promise.all([student.waitForNavigation(), student.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", {persisted:true}));
    sessionStorage.setItem("portal-faculty-generation", "999");
    window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted:true}));
  })]);
  await gate(student);
  await Promise.all([student.browserContext().close(),page.browserContext().close()]);
  console.log("PASS " + kind + " editor sign-in, create and monitor links, unavailable item, sign-out and history protection");
}

try {
  const owner = await view("faculty","exam/admin.html?create=1");
  await owner.waitForSelector(".qbuild-row");
  await rules(owner);
  await owner.browserContext().close();
  await deepLinks("exam");
  await deepLinks("assignment");
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
