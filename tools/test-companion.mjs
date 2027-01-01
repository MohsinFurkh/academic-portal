// Run like test-portal.mjs with a local Puppeteer and Chrome. Only the learning
// page, its static assets and synthetic same-origin work screens are served.
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {extname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const base = "https://portal.invalid/academic-portal/";
const read = name => readFileSync(resolve(root,name),"utf8");
const courses = JSON.parse(read("assets/learning-index.js").split("window.portalCourses = ")[1].trim().replace(/;$/,""));
const lesson = "Discrete Mathematics/Unit II/L03_truth-tables.html";
const math = courses.find(c=>c.id==="math").units[1];
const lessonNumber = 1 + math.items.findIndex(item=>item.path===lesson);
assert.equal(lessonNumber,2);
const target = (id,unit)=>base+"learning.html?course="+id+"&unit="+unit+"&view=companion";
const address = target("math",2)+"&lesson="+lessonNumber;
const question = "How many rows in a truth table?";
const unmatched = "Qzunmatchedprivate nebularquasar zzteapot?";
const synthetic = "Synthetic model output. <em>Two variables give four rows.</em>";
const errors = [];
const types = {".css":"text/css", ".js":"application/javascript", ".html":"text/html; charset=utf-8",
  ".webmanifest":"application/manifest+json",".json":"application/json"};
const browser = await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_BIN,
  args:["--disable-background-networking","--disable-sync","--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND"]});
const visible = (p,selector)=>p.waitForSelector(selector,{visible:true});
const mode = key=>'.coach [data-mode="'+key+'"]';
const capture = async (p,name)=>{
  if (!process.env.PORTAL_CAPTURE) return;
  await p.evaluate(()=>document.querySelector(".coach").scrollIntoView({behavior:"instant"}));
  await p.screenshot({path:resolve(process.env.PORTAL_CAPTURE,name+".png")});
};

async function tab(context, {width=1280, ai="absent", fallback=false}={}) {
  const p = await context.newPage();
  p.setDefaultTimeout(6500);
  await p.setViewport({width,height:860,hasTouch:width<700,isMobile:width<700});
  await p.emulateMediaFeatures([{name:"prefers-reduced-motion",value:"reduce"}]);
  await p.setRequestInterception(true);
  p.on("pageerror",e=>errors.push(p.url()+" — "+e.message));
  p.on("request",r=>{
    const url = r.url();
    // The existing masthead uses an optional Google Fonts style. Abort it locally.
    if (url.startsWith("https://fonts.googleapis.com/css2?family=Newsreader") && r.resourceType()==="stylesheet")
      return r.abort();
    const file = decodeURIComponent(url.slice(base.length).split(/[?#]/)[0]);
    if (!url.startsWith(base) || r.method()!=="GET" || /xhr|fetch|ping|websocket/.test(r.resourceType()) ||
        [question,unmatched].some(q=>decodeURIComponent(url).replaceAll("+"," ").includes(q))) {
      errors.push("Unexpected request "+r.method()+" "+url);
      return r.abort();
    }
    const work = /^(exam|assignment|viva)\/fixture\.html$/.exec(file)?.[1];
    if (work) {
      const id = work==="exam" ? "examView" : "workView";
      return r.respond({contentType:"text/html",body:'<!doctype html><link rel="icon" href="../images/icon.jpg">'+
        '<main id="'+id+'" class="hidden"></main>'+
        '<script src="../assets/assessment-lock.js" data-assessment="'+work+'"></script>'});
    }
    if (/^images\/(icon\.jpg|app-192\.png)$/.test(file)) return r.respond({status:204});
    if (/^(learning\.html|manifest\.webmanifest|assets\/(companion\/)?[\w-]+\.(css|js|json))$/.test(file)
        && existsSync(resolve(root,file)))
      return r.respond({contentType:types[extname(file)],body:read(file)});
    errors.push("Unexpected local asset "+file);
    return r.respond({status:404});
  });
  await p.evaluateOnNewDocument(({ai,synthetic,fallback})=>{
    // The separate offline suite exercises service worker caching. This test
    // keeps even the question on a non-persistent page and records transient writes.
    delete Navigator.prototype.serviceWorker;
    if (fallback) delete Navigator.prototype.locks;
    window.writes=[];
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function (...args) {
      window.writes.push(args.map(String));
      return save.apply(this,args);
    };
    const state = window.model = {available:ai,creates:0,prompts:[],destroyed:0};
    const fake = {
      async availability(){ return state.available; },
      async create(){
        state.creates++;
        if (state.failure==="create") throw new Error("Simulated model load failure");
        return {
          async prompt(input){
            state.prompts.push(input);
            if (state.failure==="prompt") throw new Error("Simulated prompt failure");
            if (state.delay) await new Promise(resolve=>{state.finish=resolve;});
            return synthetic;
          },
          destroy(){state.destroyed++;}
        };
      }
    };
    Object.defineProperty(window,"LanguageModel",{value:ai==="absent" ? undefined : fake,configurable:true});
  },{ai,synthetic,fallback});
  return p;
}

async function open(p,url=address){
  await p.goto(url);
  await visible(p,mode("ask"));
}

async function ask(p,text=question){
  await visible(p,"#coach-question");
  await p.$eval("#coach-question",(input,text)=>{
    input.value=text;
    input.dispatchEvent(new Event("input",{bubbles:true}));
  },text);
  await p.click("#coach-ask");
}

async function privateState(p){
  const state=await p.evaluate(()=>JSON.stringify([window.writes,localStorage,sessionStorage,location.href,history.state]));
  for(const fragment of [question,unmatched,synthetic]) assert.ok(!decodeURIComponent(state).replaceAll("+"," ").includes(fragment),
    "Private text appeared in saved or navigable state");
}

async function grounded(p) {
  await visible(p,".coach-answer .coach-source");
  const answer=await p.$eval(".coach-answer",node=>({
    text:node.textContent,links:[...node.querySelectorAll("a.coach-source")].map(a=>decodeURIComponent(a.href))
  }));
  assert.match(answer.text,/2\^n rows/);
  assert.ok(answer.links.length>0 && answer.links.every(href=>href.startsWith(base+lesson+"#")));
  assert.ok(answer.links.includes(base+lesson+"#method"));
}

async function checkAsk(p) {
  await open(p);
  assert.equal(await p.$eval("#coach-lesson",el=>el.value),String(lessonNumber));
  await ask(p);
  await grounded(p);
  assert.equal(await p.$("#coach-ai"),null);
  await capture(p,"coach-1280");
  if(process.env.PORTAL_CAPTURE) {
    await p.setViewport({width:320,height:1140});
    await capture(p,"coach-320");
    await p.setViewport({width:1280,height:860});
  }
  await ask(p,unmatched);
  await p.waitForFunction(()=>document.querySelector(".coach-answer")?.textContent.trim() &&
    !document.querySelector(".coach-source, .coach-generated"));
  assert.doesNotMatch(await p.$eval(".coach-answer",a=>a.textContent),/2\^n rows/);
  await privateState(p);
  await Promise.all([p.waitForNavigation(),p.select("#coach-lesson","1")]);
  await p.waitForFunction(()=>!document.querySelector(".coach-source") && !document.querySelector("#coach-question")?.value);
  await ask(p,"What is a proposition?");
  await visible(p,".coach-answer .coach-source");
  assert.ok(await p.$$eval(".coach-answer .coach-source",links=>links.every(a=>a.href.includes("L02_propositions.html"))));
  await privateState(p);
}

async function models(context){
  for(const [ai,failure] of [["available",""],["downloadable","prompt"],["available","create"]]){
    const p=await tab(context,{ai});
    await open(p);
    await ask(p,unmatched);
    await visible(p,".coach-answer");
    assert.equal(await p.$("#coach-ai"),null);
    await ask(p);
    await grounded(p);
    await visible(p,"#coach-ai");
    assert.equal(await p.evaluate(()=>model.creates),0,"Model started before opt-in");
    await p.evaluate(value=>{model.failure=value;},failure);
    await p.click("#coach-ai");
    await p.waitForFunction(()=>model.creates>0 && document.querySelector(".coach-generated")?.textContent.trim());
    if (failure) {
      await p.waitForFunction(()=>/unavailable|unable|failed|couldn.t|could not|didn.t|try again/i.test(
        document.querySelector(".coach-generated")?.textContent));
      assert.equal(await p.evaluate(()=>model.prompts.length),failure==="create" ? 0 : 1);
    } else {
      await p.waitForFunction(()=>document.querySelector(".coach-generated")?.textContent.includes("Synthetic model output"));
      assert.equal(await p.$(".coach-generated em"),null,"Generated markup was interpreted as HTML");
      const prompts=await p.evaluate(()=>model.prompts);
      assert.equal(prompts.length,1);
      assert.match(JSON.stringify(prompts),/2\^n rows/);
      assert.ok(!JSON.stringify(prompts).includes(unmatched));
    }
    await grounded(p);
    await privateState(p);
    await p.close();
  }
}

async function locks(context,fallback) {
  const p=await tab(context,{fallback,ai:"available"});
  await open(p);
  await ask(p);
  await grounded(p);
  const work=async type=>{
    const w=await tab(context,{fallback});
    await w.goto(base+type+"/fixture.html");
    return w;
  };
  const toggle=(w,active)=>w.$eval("main",(el,value)=>el.classList.toggle("hidden",!value),active);
  const locked=async ()=>{
    await visible(p,".coach-locked");
    assert.equal(await p.$(".coach :is(input,textarea,select,button,.coach-answer,.coach-pane)"),null);
    assert.ok(!(await p.$eval(".coach",el=>el.textContent)).includes(question));
  };
  const unlocked=async ()=>{
    await visible(p,"#coach-question");
    assert.equal(await p.$eval("#coach-question",el=>el.value),"");
  };
  const exam=await work("exam");
  await p.bringToFront();
  await p.evaluate(()=>{model.delay=true;});
  await p.click("#coach-ai");
  await p.waitForFunction(()=>typeof model.finish==="function");
  await toggle(exam,true);
  await p.bringToFront();
  await locked();
  assert.equal(await p.evaluate(()=>{model.finish();return model.destroyed;}),1,"Old model session survived assessment");
  await p.reload();
  await locked();
  const assignment=await work("assignment");
  await toggle(assignment,true);
  await p.bringToFront();
  await toggle(exam,false);
  await p.reload();
  await locked();
  await toggle(assignment,false);
  await unlocked();
  await toggle(assignment,true);
  await locked();
  await toggle(assignment,false);
  await unlocked();
  if (!fallback) {
    const viva=await work("viva");
    await p.bringToFront();
    await locked();
    await viva.close();
    await unlocked();
  }
  await privateState(p);
  await Promise.all([exam.close(),assignment.close(),p.close()]);
}

// Run every mode at the narrowest supported width, including units without
// lectures. Verify the author-provided hints and worked answers stay separate.
async function exerciseUnit() {
  const one=selector=>document.querySelector(".coach "+selector);
  const {unit,sheet,course}=window.portalStudy.selection;
  const data=sheet(unit);
  const check=(ok,message)=>{ if(!ok) throw new Error(message); };
  const shown=el=>el?.checkVisibility({visibilityProperty:true});
  const fits=key=>check(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,key+" overflows");
  const wait=async (condition,message)=>{
    for(let i=0;i<75;i++){
      if(condition()) return;
      await new Promise(r=>setTimeout(r,20));
    }
    throw new Error(message);
  };
  const text=()=>one(".coach-pane").textContent;
  for(const key of ["ask","explain","hint","test","gaps"]){
    const button=one('[data-mode="'+key+'"]');
    check(shown(button) && !button.disabled,key+" mode inaccessible");
    button.click();
    if(key==="ask"){
      if (unit.items.length) await wait(()=>shown(one("#coach-question")),"Missing lecture question field");
      else {
        await wait(()=>/no lecture/i.test(text()),"Missing explanation for units without lectures");
        check(!one("#coach-question"),"Question enabled without a source");
      }
    } else if(key==="explain"){
      await wait(()=>text().includes(data.explain),"Missing alternate explanation");
    } else if(key==="hint"){
      await wait(()=>shown(one("#coach-hint")),"Missing hint control");
      const difficulty=one(".coach-pane select");
      for (const [index,[prompt,solution]] of data.practice.entries()){
        difficulty.selectedIndex=index;
        difficulty.dispatchEvent(new Event("change"));
        check(text().includes(prompt),"Wrong practice question");
        check(!shown(one(".coach-tip")) && !shown(one(".coach-worked")),"Hint or solution revealed early");
        one("#coach-hint").click();
        check(one(".coach-tip").textContent===data.hints[index],"Wrong hint");
        check(!shown(one(".coach-worked")),"Hint revealed solution");
        fits("hint");
        one("#coach-solution").click();
        check(one(".coach-worked").textContent===solution,"Wrong solution");
        fits("solution");
      }
    } else {
      const choices=".coach-choices button[data-index]";
      await wait(()=>shown(one(choices)),"Missing "+key+" choices");
      fits(key);
      const prior=key==="gaps" && data.review.length ? course.units.find(u=>u.label===data.review[0]) : unit;
      const [prompt,options,right,why]=sheet(prior).quiz[0];
      check(text().includes(prompt),"Wrong question from "+prior.label);
      const index=key==="gaps" ? (right+1)%options.length : right;
      one(choices+'[data-index="'+index+'"]').click();
      await wait(()=>shown(one(".coach-feedback")),"Missing "+key+" feedback");
      check(one(".coach-feedback").textContent===(key==="gaps"?"Review this point. ":"Correct. ")+why,"Wrong feedback");
      const link=new URL(one(".coach-task a").href);
      check(link.searchParams.get("unit")===String(prior.number) && link.searchParams.get("view")==="revision","Wrong review link");
      if(key==="gaps"){
        check(one(".coach-review").textContent.includes(sheet(prior).outcome),"Missing review objective");
        check(new URL(one(".coach-review a").href).hash==="#practice","Missing targeted practice");
      }
      if(key==="test" && one("#coach-generate")){
        one("#coach-generate").click();
        check(text().includes("____"),"Recall question has no gap");
        one(choices).click();
        check(shown(one(".coach-feedback")),"Recall gave no feedback");
        check(!unit.items.length || shown(one(".coach-source")),"Missing recall source");
      }
    }
    fits(key);
  }
}

async function mobile(context){
  const p=await tab(context,{width:320});
  let done=0;
  for(const c of courses) for(const [i] of c.units.entries()){
    try {
      await open(p,target(c.id,i+1));
      await p.evaluate(exerciseUnit);
      if (c.id==="math" && i===1) await capture(p,"companion-mobile");
      done++;
    } catch(e){throw new Error(c.id+" unit "+(i+1)+" — "+e.message);}
  }
  assert.equal(done,79);
  console.log("PASS",done,"units × five companion modes at 320 px");
}

async function scenario(name,check){
  const context=await browser.createBrowserContext();
  try {
    await check(context);
    console.log("PASS",name);
  } catch(e){
    errors.push(name+" — "+e.message);
    console.error("FAIL",name,e.message);
  } finally {await context.close();}
}

try {
  await scenario("Grounded answers, no-match, source isolation and privacy",async c=>checkAsk(await tab(c)));
  await scenario("On-device model opt-in, load failure and prompt failure",models);
  await scenario("Exam, assignment and viva activity across tabs",c=>locks(c,false));
  await scenario("Assessment fallback without Web Locks",c=>locks(c,true));
  await scenario("Course coverage and layout",mobile);
  if (errors.length) throw new Error(errors.slice(0,12).join("\n"));
} finally {await browser.close();}
