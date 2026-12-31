// Exercise the actual service worker in a deterministic Cache Storage fixture.
// No server or browser is needed. Real Chrome coverage is in test-offline.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash, webcrypto} from "node:crypto";
import vm from "node:vm";

const scope = "https://portal.invalid/academic-portal/";
const root = new URL("../",import.meta.url);
const worker = readFileSync(new URL("sw.js",root),"utf8");
const digest = value=>createHash("sha256").update(value).digest("hex");
const url = path=>new URL(path,scope).href;
const A = "Discrete Mathematics/Unit I/First.html";
const B = "Discrete Mathematics/Unit II/Second.html";
const image = "Discrete Mathematics/Unit I/plot.png";
const fixture = (version="1")=>{
  const contents = {
    "index.html":"Home "+version, "learning.html":"Roadmap", "assets/learning.js":"public()",
    "Discrete Mathematics/index.html":"Guide", [A]:"First "+version, [B]:"Second", [image]:"Plot",
    "assets/companion/math-1.js":"Hints", "assets/companion/math-2.js":"Examples"
  };
  const units = {
    "math:1":{lessons:[A],size:20,corpus:"assets/companion/math-1.js"},
    "math:2":{lessons:[B],size:20,corpus:"assets/companion/math-2.js"},
  };
  for (let i=1;i<=31;i++) {
    contents["Reading/"+i+".html"]="Extra "+i;
    units["math:2"].lessons.push("Reading/"+i+".html");
  }
  const hashes=Object.fromEntries(Object.entries(contents).map(([key,text])=>[key,digest(text)]));
  return {contents,index:{version,hashes,units,core:Object.keys(contents).slice(0,4),images:{[A]:[image]},disabledPaths:[]}};
};

function system() {
  const stores = new Map();
  const writes = [];
  const caches = {
    async keys(){return [...stores.keys()];},
    async delete(key){return stores.delete(key);},
    async match(target,{cacheName}){return stores.get(cacheName)?.match(target);},
    async open(key) {
      if (!stores.has(key)) {
        const values = new Map();
        stores.set(key,{
          async put(url,content) {
            if (caches.quota===url) throw new DOMException("No space","QuotaExceededError");
            writes.push(url);
            values.set(url,content);
          },
          async keys(){return [...values.keys()].map(url=>({url}));},
          async match(url){return values.get(url)?.clone();},
        });
      }
      return stores.get(key);
    },
  };
  return {caches,writes,stores};
}

function service({caches},version) {
  const {contents,index}=fixture(version);
  const events={};
  const server={offline:false,corrupt:null,bad:null,private:null,requests:[],checks:0};
  const self = {
    PORTAL_OFFLINE:index,
    registration:{scope,async update(){server.checks++;}},
    clients:{async claim(){}},async skipWaiting(){},
    addEventListener(type,fn){events[type]=fn;},
  };
  async function fetch(r,options) {
    if (server.offline) throw new TypeError("Offline");
    if (typeof r==="string") {
      assert.equal(options.credentials,"omit");
      assert.equal(options.redirect,"error");
      assert.equal(options.referrerPolicy,"no-referrer");
    }
    const path=decodeURIComponent((r.url || r).slice(scope.length).split("?")[0]);
    server.requests.push(path);
    if (path===server.bad || !contents[path]) return new Response("Not found",{status:404});
    const headers={"x-user":"sensitive","content-type":"text/html"};
    if (path===server.private) headers["Cache-Control"]="private, no-store";
    return new Response(path===server.corrupt?"Login instead":contents[path],{headers});
  }
  vm.runInNewContext(worker,{self,importScripts(){},caches,crypto:webcrypto,Response,URL,
    Headers,TypeError,fetch,console});
  const fire = async (type,props={})=>{
    const waits=[];
    let response;
    events[type]({...props,waitUntil:p=>waits.push(p),respondWith(r){response=r;}});
    await Promise.all(waits);
    return response;
  };
  async function action(type,fields={},client=scope) {
    const replies=[];
    await fire("message",{source:{url:client},data:{type,...fields},
      ports:[{postMessage(v){replies.push(structuredClone(v));}}]});
    return replies.at(-1);
  }
  async function visit(path,extra={}) {
    return fire("fetch",{request:{url:url(path),method:"GET",mode:"navigate",headers:new Headers(),...extra}});
  }
  return {server,action,visit,fire,install:async()=>{await fire("install");await fire("activate");}};
}

test("allowlist matches public files exactly, never the database viva or a private application",()=>{
  const self={};
  vm.runInNewContext(readFileSync(new URL("offline-catalogue.js",root),"utf8"),{self});
  const data=self.PORTAL_OFFLINE;
  assert.ok(data.disabledPaths.includes("Database Systems/database_lab_viva.html"));
  assert.equal(Object.keys(data.units).length,74);
  assert.equal(Object.values(data.units).flatMap(unit=>unit.lessons).length,300);
  for (const [path,hash] of Object.entries(data.hashes)) {
    assert.doesNotMatch(path,/^(quiz|exam|assignment|faculty|tools|Claude outputs)\/|firebase|\.sqlite|database_lab_viva|admin\.html/i);
    assert.equal(digest(readFileSync(new URL(path,root))),hash,path);
  }
});

test("scope, URL filters and user-specific requests bypass both caching and offline fallback",async()=>{
  const state=system(), sw=service(state);
  await sw.install();
  sw.server.offline=true;
  for (const path of ["exam/index.html","quiz/admin.html","assignment/index.html","faculty/index.html",
      "assets/firebase-config.js","/api/papers","../index.html","courseNotices/math","images/secret.jpg",
      "https://third-party.invalid/index.html","learning.html?course=math&token=123",
      "learning.html?course=math&course=ml","learning.html?view=admin","learning.html?unit=99",A+"?session=secret"]) {
    assert.equal(await sw.visit(path),undefined,path);
  }
  for (const extra of [{method:"POST"},{headers:new Headers({Authorization:"Bearer private"})},
      {headers:new Headers({Range:"bytes=0-100"})},{cache:"no-store"}]) {
    assert.equal(await sw.visit("index.html",extra),undefined);
  }
  assert.equal(await sw.action("clear",{},url("exam/index.html")),undefined);
  assert.equal((await sw.action("visit",{path:"faculty/index.html"})).ok,false);
  assert.equal((await sw.action("download",{unit:"../quiz"})).ok,false);
  assert.equal(await (await sw.visit("")).text(),"Home 1");
  assert.equal(await (await sw.visit("Discrete Mathematics/")).text(),"Guide");
  assert.equal(await (await sw.visit("learning.html?course=math&unit=1&view=companion&lesson=0")).text(),"Roadmap");
  assert.equal((await sw.visit(A)).status,503);
  assert.equal((await sw.visit(image,{mode:"same-origin"})).type,"error");
  assert.ok(state.writes.every(v=>!v.includes("?")));
});

test("first visit and navigation capture a lesson, its local images and companion; course downloads are independent",async()=>{
  const state=system(), sw=service(state);
  await sw.install();
  await state.caches.open("other-site");
  assert.deepEqual((await sw.action("visit",{path:A})).recentPaths,[A]);
  assert.equal(await (await sw.visit(B)).text(),"Second");
  assert.deepEqual((await sw.action("status")).recentPaths,[B,A]);
  const results=await Promise.all([sw.action("download",{unit:"math:1"}),sw.action("download",{unit:"math:1"})]);
  for (const result of results) {
    assert.deepEqual(result.units,["math:1"]);
    assert.deepEqual(result.recentPaths,[B]);
  }
  sw.server.offline=true;
  assert.equal(await (await sw.visit(image)).text(),"Plot");
  assert.equal(await (await sw.visit("assets/companion/math-2.js")).text(),"Examples");
  assert.equal((await sw.visit(A)).headers.has("x-user"),false);
  assert.deepEqual((await sw.action("remove",{unit:"math:1"})).units,[]);
  assert.equal((await sw.visit(A)).status,503);
  assert.equal(await (await sw.visit(B)).text(),"Second");
  assert.equal((await sw.action("clear")).recent,0);
  assert.equal((await sw.visit(B)).status,503);
  assert.equal(await (await sw.visit("index.html")).text(),"Home 1");
  assert.ok(state.stores.has("other-site"));
});

test("quota, incomplete downloads, private responses and captive portals cannot create a false saved unit",async()=>{
  const state=system(), sw=service(state);
  await sw.install();
  await sw.action("visit",{path:B});
  const before=await state.caches.keys();
  for (const [obj,k,v] of [[state.caches,"quota",url(image)],[sw.server,"bad",image],
      [sw.server,"corrupt",A],[sw.server,"private",A]]) {
    obj[k]=v;
    const result=await sw.action("download",{unit:"math:1"});
    assert.equal(result.ok,false);
    assert.deepEqual((await sw.action("status")).units,[]);
    assert.deepEqual(await state.caches.keys(),before);
    obj[k]=null;
  }
});

test("a failed deployment leaves the previous offline library intact; successful upgrades retain and update both types",async()=>{
  const state=system(), old=service(state,"1");
  await old.install();
  await old.action("download",{unit:"math:1"});
  await old.action("visit",{path:B});
  await old.action("refresh");
  assert.equal(old.server.checks,1);
  const changed=service(state,"2"), before=await state.caches.keys();
  changed.server.bad=A;
  await assert.rejects(changed.install());
  assert.deepEqual(await state.caches.keys(),before);
  old.server.offline=true;
  assert.equal(await (await old.visit(A)).text(),"First 1");
  changed.server.bad=null;
  await changed.install();
  changed.server.offline=true;
  assert.equal(await (await changed.visit(A)).text(),"First 2");
  assert.equal(await (await changed.visit("index.html")).text(),"Home 2");
  assert.equal(await (await changed.visit(B)).text(),"Second");
  assert.deepEqual((await changed.action("status")).units,["math:1"]);
  assert.ok((await state.caches.keys()).every(n=>n.endsWith("@2")));
});

test("automatic saves are bounded separately from explicitly downloaded units",async()=>{
  const sw=service(system());
  await sw.install();
  await sw.action("download",{unit:"math:1"});
  for (let i=1;i<=31;i++) await sw.action("visit",{path:"Reading/"+i+".html"});
  const result=await sw.action("status");
  assert.deepEqual(result.units,["math:1"]);
  assert.equal(result.recent,30);
  assert.equal(result.recentPaths[0],"Reading/31.html");
  assert.ok(!result.recentPaths.includes("Reading/1.html"));
});
