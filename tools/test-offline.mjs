// Real service worker, Cache Storage and navigations in an isolated Chrome profile.
// As in test-portal.mjs, PUPPETEER_MODULE and CHROME_BIN can point to local installs.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {extname,join} from "node:path";
import vm from "node:vm";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = new URL("../",import.meta.url);
const prefix = "/academic-portal/";
const source = readFileSync(new URL("offline-catalogue.js",root));
const self = {};
vm.runInNewContext(source.toString(),{self});
const {hashes,units,version,images} = self.PORTAL_OFFLINE;
const files = new Map([["offline-catalogue.js",source],["sw.js",readFileSync(new URL("sw.js",root))]]);
for (const [path,hash] of Object.entries(hashes)) {
  const body = readFileSync(new URL(path,root));
  assert.equal(createHash("sha256").update(body).digest("hex"),hash,"Rebuild offline catalogue for "+path);
  files.set(path,body);
}
const privatePaths = ["exam/index.html","quiz/admin.html","assignment/index.html","faculty/index.html",
  "assets/firebase-config.js","api/example","Database Systems/database_lab_viva.html","learning.html?token=private"];
const mime = {".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",
  ".json":"application/json",".jpg":"image/jpeg",".jpeg":"image/jpeg",".png":"image/png",".svg":"image/svg+xml",
  ".webmanifest":"application/manifest+json",".md":"text/markdown"};
let connected = true, corrupt;
// Serve only public files and inert sentinels. Dropping the socket also cuts off
// worker requests, which are not always affected by tab-level offline emulation.
const server = createServer((req,res)=>{
  if (!connected) return req.socket.destroy();
  if (!req.url.startsWith(prefix)) return res.writeHead(404).end();
  const relative = decodeURIComponent(req.url.slice(prefix.length));
  if (privatePaths.includes(relative))
    return res.writeHead(200,{"Cache-Control":"private, no-store"}).end("Private test response");
  let path = relative.split("?")[0];
  if (!path || path.endsWith("/")) path += "index.html";
  if (!files.has(path)) return res.writeHead(404).end();
  res.writeHead(200,{"Content-Type":mime[extname(path)] || "application/octet-stream",
    "Cache-Control":"no-cache","Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; "+
      "style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; worker-src 'self'"});
  res.end(path===corrupt ? "Wrong document" : files.get(path));
});

const browser = await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_BIN,
  args:["--disable-background-networking","--disable-sync","--disable-component-update","--no-proxy-server",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
try {
  await new Promise((resolve,reject)=>server.on("error",reject).listen(0,"127.0.0.1",resolve));
  const base = "http://127.0.0.1:"+server.address().port+prefix;
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror",e=>errors.push(page.url()+" "+e.message));
  page.setDefaultTimeout(12000);
  const open = async (path,status=200)=>{
    const response = await page.goto(base+path,{waitUntil:"load"});
    assert.equal(response.status(),status,path);
    if (!connected) assert.ok(response.fromServiceWorker(),path+" should be served by the worker");
  };
  const network = async enabled=>{
    connected = enabled;
    await page.setOfflineMode(!enabled);
    assert.equal(await page.evaluate(()=>navigator.onLine),enabled);
  };
  const command = (type,unit)=>page.evaluate(data=>new Promise((resolve,reject)=>{
    const channel = new MessageChannel(), progress = [];
    const timeout = setTimeout(()=>reject(Error("No reply for "+data.type)),15000);
    channel.port1.onmessage = ({data})=>{
      if (data.progress) { progress.push(data.done); return; }
      clearTimeout(timeout);
      channel.port1.close();
      resolve({...data,progress});
    };
    navigator.serviceWorker.controller.postMessage(data,[channel.port2]);
  }),{type,unit});
  const privateReads = ()=>page.evaluate((base,paths)=>Promise.all(paths.map(async path=>{
    try { return await (await fetch(base+path)).text(); } catch { return null; }
  })),base,privatePaths);
  const checkLibrary = async ()=>{
    const cached = await page.evaluate(async ()=>{
      const urls = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const body = await (await cache.match(request)).arrayBuffer();
          const hash = await crypto.subtle.digest("SHA-256",body);
          urls.push([request.url,Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")]);
        }
      }
      return urls;
    });
    assert.ok(cached.length>0);
    for (const [url,hash] of cached) {
      assert.ok(url.startsWith(base));
      assert.equal(hash,hashes[decodeURIComponent(url.slice(base.length))],"Unexpected cached response at "+url);
    }
  };

  // A direct lesson visit would hide a missing registration on the normal
  // project root. Start with a distinct, empty profile for the installed URL.
  const fresh = await browser.createBrowserContext();
  try {
    const launch = await fresh.newPage();
    await launch.goto(base);
    await launch.waitForFunction(() => navigator.serviceWorker.controller);
    assert.equal(await launch.evaluate(() => navigator.serviceWorker.controller.scriptURL),base+"sw.js");
    assert.ok(await launch.evaluate(async () => !!await caches.match(new URL("index.html",location.href))));
    console.log("PASS first visit at the project root installs the offline library");
  } finally { await fresh.close(); }

  const first = units["math:1"].lessons[0], other = units["math:3"].lessons[0];
  const pack = units["math:2"];
  await open(first);
  await page.waitForFunction(()=>navigator.serviceWorker.controller);
  await page.waitForFunction(async ()=>(await caches.keys()).some(name=>name.includes(":read:")));
  const initial = await command("status");
  assert.equal(initial.version,version);
  assert.deepEqual(initial.recentPaths,[first]);
  await open(other);
  assert.deepEqual((await command("status")).recentPaths,[other,first]);
  console.log("PASS first visit before worker control and later lesson capture");

  await open("");
  const cdp = await page.createCDPSession();
  const manifest = await cdp.send("Page.getAppManifest");
  assert.equal(manifest.url,base+"manifest.webmanifest");
  assert.deepEqual(manifest.errors.filter(e=>e.critical),[]);
  const app = JSON.parse(manifest.data);
  assert.equal(new URL(app.scope,manifest.url).href,base);
  assert.equal(new URL(app.start_url,manifest.url).href,base);
  assert.equal(app.display,"standalone");
  for (const n of [192,512]) {
    const url = new URL(app.icons.find(i=>i.sizes===n+"x"+n).src,manifest.url);
    assert.deepEqual(await page.evaluate(async src=>{
      const img = new Image();
      img.src = src;
      await img.decode();
      return [img.naturalWidth,img.naturalHeight];
    },url.href),[n,n]);
  }
  assert.ok((await privateReads()).every(body=>body==="Private test response"));
  console.log("PASS Chrome manifest, install scope, icons and online access to synthetic restricted routes");
  console.log("Chrome on-device model:",await page.evaluate(async ()=>{
    if (!window.LanguageModel?.availability) return "API absent";
    try {
      return await window.LanguageModel.availability({expectedInputs:[{type:"text",languages:["en"]}],
        expectedOutputs:[{type:"text",languages:["en"]}]});
    } catch (error) { return error.name; }
  }));

  corrupt = pack.lessons.at(-1);
  assert.equal((await command("download","math:2")).ok,false);
  assert.deepEqual((await command("status")).units,[]);
  corrupt = null;
  const result = await command("download","math:2");
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(result.units,["math:2"]);
  assert.equal(result.progress.at(-1),pack.lessons.length+1);
  const illustration = Object.keys(images)[0];
  if (illustration) await open(illustration);
  await open("learning.html?course=math&unit=2");
  await checkLibrary();
  console.log("PASS corrupt download rollback, retry, progress and exact cache contents");

  const waitButton = label=>page.waitForFunction(text=>{
    const control = document.querySelector("#offline-unit");
    return control && !control.disabled && control.textContent.startsWith(text);
  },{},label);
  const waitMessage = label=>page.waitForFunction(text=>
    document.querySelector("#offline [role=status]")?.textContent.includes(text),{},label);
  await waitButton("Remove download");
  await page.click("#offline-unit");
  await waitButton("Download unit");
  await waitMessage("Reading copies removed");
  assert.deepEqual((await command("status")).units,[]);
  corrupt = pack.lessons.at(-1);
  await page.click("#offline-unit");
  await waitMessage("unavailable or changed");
  await waitButton("Download unit");
  assert.equal(await page.$("#offline .offline-row"),null);
  corrupt = null;
  await page.click("#offline-unit");
  await waitButton("Remove download");
  await waitMessage("Unit saved");
  await page.click(".offline-jump");
  await page.waitForSelector("#offline[open] .offline-row a",{visible:true});
  assert.equal(await page.$eval("#offline .offline-row a",a=>a.href),base+"learning.html?course=math&unit=2");
  assert.equal(await page.evaluate(()=>location.hash),"#offline");
  await network(false);
  await waitMessage("Offline · 1 downloaded unit");
  for (const width of [320,1280]) {
    await page.setViewport({width,height:900});
    await page.mouse.move(0,0);
    await page.evaluate(async ()=>{
      // Finish layout after the viewport change before capturing the sticky header.
      await new Promise(resolve=>requestAnimationFrame(resolve));
      window.scrollTo({top:0,behavior:"instant"});
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),"Overflow at "+width);
    if (process.env.OFFLINE_SCREENSHOTS) await page.screenshot({
      path:join(process.env.OFFLINE_SCREENSHOTS,"offline-"+width+".png"), fullPage:true});
  }
  await waitButton("Remove download");
  console.log("PASS download and removal controls, error and success feedback, library link and narrow screens");

  await open("");
  assert.ok(await page.$("#courses"));
  await open("Discrete Mathematics/");
  await open("learning.html?course=math&unit=2&view=revision");
  assert.match(await page.$eval("#learning",el=>el.innerText),/Mathematical logic/i);
  await open("learning.html?course=math&unit=2&view=companion&lesson=1");
  await page.waitForSelector("#coach-question");
  await page.type("#coach-question","proposition truth value");
  await page.click("#coach-ask");
  await page.waitForSelector(".coach-answer .coach-source");
  assert.ok((await page.$eval(".coach-answer .coach-source",el=>el.href)).startsWith(new URL(pack.lessons[0],base).href));
  for (const path of [pack.corpus,units["math:1"].corpus,units["math:3"].corpus,...(images[illustration] || [])]) {
    assert.equal(await page.evaluate(async url=>(await fetch(url)).status,base+path),200,path);
  }
  assert.ok((await privateReads()).every(body=>body===null),"Private URLs must have no offline response");
  await open(first);
  await open(other);
  for (const lesson of pack.lessons) {
    await open(lesson);
    assert.ok(await page.$(".learn-tools"),lesson);
  }
  console.log("PASS offline reading, course guide, revision, companion data, local images and exclusions");

  const note = "Offline note (fixture)";
  await page.click('.learn-tools [data-field="bookmark"]');
  await page.click('.learn-tools [data-field="done"]');
  await page.click('.learn-tools [data-field="note"]');
  await page.type("portal-study >>> textarea",note);
  await page.click("portal-study >>> #save");
  await page.click("portal-study >>> #close");
  await checkLibrary();
  await open("learning.html?course=math&unit=4");
  await page.waitForSelector("#offline-unit");
  // Chrome can reset the emulated onLine flag when it changes renderers.
  // Keep the server disconnected and reapply emulation before reconnecting.
  await network(false);
  await page.waitForSelector("#offline-unit:disabled");
  await network(true);
  await waitButton("Download unit");
  await waitMessage("Checked for updates");
  assert.equal((await command("refresh")).ok,true);

  // A real Pages deployment can change only the imported catalogue, leaving
  // sw.js byte-identical. Simulate a revised lecture in memory and check that
  // reconnect updates the existing pack without relying on a manual download.
  const upgraded = pack.lessons[0];
  const body = Buffer.concat([files.get(upgraded),Buffer.from("\n<!-- Revised public lecture -->")]);
  const next = {...self.PORTAL_OFFLINE,version:version+"-test-refresh",
    hashes:{...hashes,[upgraded]:createHash("sha256").update(body).digest("hex")}};
  files.set(upgraded,body);
  files.set("offline-catalogue.js",Buffer.from("self.PORTAL_OFFLINE = "+JSON.stringify(next)+";"));
  await network(false);
  await waitMessage("Offline · 1 downloaded unit");
  await page.evaluate(()=>{window.previousWorker=navigator.serviceWorker.controller;});
  await network(true);
  await page.waitForFunction(()=>navigator.serviceWorker.controller &&
    navigator.serviceWorker.controller!==window.previousWorker,{timeout:30000});
  const updated = await command("status");
  assert.equal(updated.version,next.version);
  assert.deepEqual(updated.units,["math:2"]);
  assert.ok(updated.recentPaths.includes(first));
  await network(false);
  const revised = await page.evaluate(async path=>(await fetch(path)).text(),base+upgraded);
  assert.equal(revised,body.toString());
  await network(true);
  console.log("PASS real catalogue-only update on reconnect, preserving the selected pack and recent readings");

  assert.deepEqual((await command("remove","math:2")).units,[]);
  await network(false);
  await open(pack.lessons[0],503);
  assert.match(await page.title(),/Connect to open/);
  await open(first);
  const cleared = await command("clear");
  assert.deepEqual(cleared.units,[]);
  assert.deepEqual(cleared.recentPaths,[]);
  await open(other,503);
  await open("learning.html?course=math&view=saved");
  assert.ok((await page.$eval("#learning",el=>el.innerText)).includes(note));
  await network(true);
  await open(pack.lessons.at(-1));
  for (const field of ["bookmark","done"])
    assert.ok(await page.$('.learn-tools [data-field="'+field+'"][aria-pressed=true]'));
  await page.click('.learn-tools [data-field="note"]');
  assert.equal(await page.$eval("portal-study >>> textarea",el=>el.value),note);
  await open("Data Structures and Algorithms/index.html");
  for (let i=1;i<=6;i++) assert.equal((await command("download","dsa:"+i)).ok,true);
  await network(false);
  for (let i=1;i<=6;i++) {
    const lessons=units["dsa:"+i].lessons;
    for (const path of [lessons[0],lessons.at(-1)]) {
      await open(path);
      await page.waitForSelector(".sandbox output",{visible:true});
      assert.equal(await page.$$eval("#practice details",ds=>ds.length),3);
    }
  }
  await open("learning.html?course=dsa&unit=5&view=companion&lesson=10");
  await page.waitForSelector("#coach-question");
  await page.type("#coach-question","tentative distances");
  await page.click("#coach-ask");
  await page.waitForSelector(".coach-answer .coach-source");
  await network(true);
  console.log("PASS offline DSA lectures, labs and local companion after downloading all six units");
  assert.deepEqual(errors,[]);
  console.log("PASS reconnect, refresh, remove, clear, correct 503 and persistence of notes, bookmarks and progress");
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
