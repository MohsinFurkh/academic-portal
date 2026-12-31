// A public reading library only. There is no general-purpose runtime cache.
"use strict";
importScripts("./offline-catalogue.js");

const {core, hashes, images, units, version, disabledPaths} = self.PORTAL_OFFLINE;
const base = new URL(self.registration.scope);
const prefix = "academic-portal:" + base.href + ":";
const urlFor = path => new URL(path, base).href;
const recentLimit = 30;
const bundles = new Map(), destinations = new Map(), lessons = new Map();
const sizes = {};

function bundle(key, files) {
  const b = {key, name:prefix + key + "@" + version, files:[...new Set(files)]};
  bundles.set(key, b);
  for (const file of b.files) {
    if (!destinations.has(file)) destinations.set(file, []);
    destinations.get(file).push(b);
  }
  return b;
}
const shell = bundle("core", core);
for (const [id, unit] of Object.entries(units)) {
  sizes[id] = unit.size;
  const files = unit.lessons.flatMap(path => [path, ...(images[path] || [])]);
  const pack = bundle("unit:" + id, [unit.corpus, ...files]);
  for (const path of unit.lessons) {
    const recent = bundle("read:" + path, [path, unit.corpus, ...(images[path] || [])]);
    lessons.set(path, {pack, recent});
  }
}

// Only the learning page varies by query string. Its filters are resolved
// client-side against the same static document, without persisting the query.
function route(address) {
  const url = new URL(address);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) ||
      url.username || url.password || /%2f|%5c/i.test(url.pathname)) return;
  let path;
  try { path = decodeURIComponent(url.pathname.slice(base.pathname.length)); }
  catch { return; }
  if (!path || path.endsWith("/")) path += "index.html";
  if (!destinations.has(path)) return;
  if (url.search) {
    if (path !== "learning.html") return;
    const params = url.searchParams;
    const course = params.get("course") ?? "math";
    if (!Object.hasOwn(units, course + ":" + (params.get("unit") ?? "1"))) return;
    for (const [name, value] of params) {
      if (params.getAll(name).length !== 1 || !["course","unit","lesson","view"].includes(name)) return;
      if (name === "view" && !["roadmap","saved","revision","companion"].includes(value)) return;
      if (name === "lesson" && !/^\d{1,4}$/.test(value)) return;
    }
  }
  return path;
}

// Only build-time bytes can enter the cache. Fetch without cookies or referrer,
// check the digest and keep just the static body and public response headers.
async function verified(path, response) {
  if (response?.status !== 200 || response.redirected ||
      /private|no-store/i.test(response.headers.get("cache-control") || "") ||
      /cookie|authorization|\*/i.test(response.headers.get("vary") || "")) return null;
  const body = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", body);
  const hex = Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2, "0")).join("");
  if (hex !== hashes[path]) return null;
  const headers = new Headers();
  for (const key of ["content-type","content-security-policy","x-content-type-options","referrer-policy"]) {
    if (response.headers.has(key)) headers.set(key,response.headers.get(key));
  }
  return new Response(body,{headers});
}
async function readFile(path, previous) {
  const url = urlFor(path);
  if (previous) {
    const old = await verified(path, await previous.match(url));
    if (old) return old;
  }
  const response = await fetch(url,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-cache"});
  const copy = await verified(path,response);
  if (!copy) throw Error("A file was unavailable or changed. Refresh the portal online and try again.");
  return copy;
}

function keyOf(name) {
  if (!name.startsWith(prefix)) return;
  return name.slice(prefix.length, name.lastIndexOf("@"));
}

async function complete(b, names) {
  if (!names.includes(b.name)) return false;
  const entries = await (await caches.open(b.name)).keys();
  const urls = new Set(entries.map(r=>r.url));
  return urls.size === b.files.length && b.files.every(f=>urls.has(urlFor(f)));
}

// The previous worker continues serving its own version until the new shell
// and every retained download are ready. A quota or network failure rolls back.
async function stage(b, names, notify) {
  if (await complete(b,names)) return;
  const oldName = names.find(n => keyOf(n) === b.key && n !== b.name);
  const previous = oldName && await caches.open(oldName);
  if (names.includes(b.name)) await caches.delete(b.name);
  const cache = await caches.open(b.name);
  try {
    let done = 0;
    for (let i=0; i<b.files.length; i+=6) {
      const batch = b.files.slice(i,i+6);
      const writes = await Promise.allSettled(batch.map(async path=>{
        await cache.put(urlFor(path), await readFile(path,previous));
        notify?.({progress:true,done:++done,total:b.files.length});
      }));
      const failure = writes.find(r=>r.status==="rejected");
      if (failure) throw failure.reason;
    }
  } catch (e) {
    await caches.delete(b.name);
    throw e;
  }
}

async function install() {
  const names = await caches.keys();
  const wanted = new Set([shell]);
  for (const name of names) {
    const b = bundles.get(keyOf(name));
    if (b) wanted.add(b);
  }
  try {
    for (const b of wanted) await stage(b,names);
    await self.skipWaiting();
  } catch (e) {
    for (const b of wanted) if (!names.includes(b.name)) await caches.delete(b.name);
    throw e;
  }
}

self.addEventListener("install",event=>event.waitUntil(install()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && bundles.get(keyOf(name))?.name!==name) await caches.delete(name);
  }
  await self.clients.claim();
})()));

// Serialise operations from multiple tabs, including automatic saves on visit.
let queue = Promise.resolve();
function schedule(task) {
  const next = queue.then(task);
  queue = next.catch(()=>{});
  return next;
}

async function visit(path) {
  const entry = lessons.get(path);
  if (!entry) throw Error("This page is not available for offline reading.");
  const names = await caches.keys();
  if (await complete(entry.pack,names) || await complete(entry.recent,names)) return;
  await stage(entry.recent,names);
  const recent = names.filter(n=>keyOf(n)?.startsWith("read:") &&
    bundles.get(keyOf(n))?.name===n && n!==entry.recent.name);
  while (recent.length>=recentLimit) await caches.delete(recent.shift());
}

async function offline(path, request) {
  const names = await caches.keys();
  for (const b of destinations.get(path)) {
    if (!names.includes(b.name)) continue;
    const copy = await caches.match(urlFor(path),{cacheName:b.name});
    if (copy) return copy;
  }
  if (request.mode !== "navigate") return Response.error();
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Connect to open this page</title><style>body{font:1rem/1.6 system-ui;background:#faf8f5;' +
    'color:#191713;max-width:36rem;margin:12vh auto;padding:1rem}h1{font:2rem Georgia}a{color:#97431f}</style>' +
    '<h1>This page isn’t saved offline</h1><p>Reconnect to open it or choose a downloaded unit.</p>' +
    '<a href="'+urlFor("learning.html")+'">My learning</a> · <a href="'+urlFor("index.html")+'">Portal home</a></html>',
    {status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
}

self.addEventListener("fetch", event=>{
  const r = event.request;
  if (r.method!=="GET" || r.headers.has("authorization") || r.headers.has("range") || r.cache==="no-store") return;
  const path = route(r.url);
  if (!path) return;
  const live = fetch(r);
  event.respondWith(live.catch(()=>offline(path,r)));
  if (lessons.has(path) && r.mode==="navigate") {
    event.waitUntil(live.then(response=>response.ok && schedule(()=>visit(path))).catch(()=>{}));
  }
});

async function status() {
  const names = await caches.keys();
  const saved = [], recentPaths = [];
  for (const name of names) {
    const key = keyOf(name);
    const b = bundles.get(key);
    if (!b || b===shell || b.name!==name || !await complete(b,names)) continue;
    if (key.startsWith("unit:")) saved.push(key.slice(5));
    if (key.startsWith("read:")) recentPaths.unshift(key.slice(5));
  }
  return {ok:true,version,units:saved,recent:recentPaths.length,recentPaths,sizes,disabledPaths};
}

async function action(data, send) {
  switch (data.type) {
    case "status": break;
    case "visit": await visit(data.path); break;
    case "download":
    case "remove": {
      const pack = bundles.get("unit:" + data.unit);
      if (!pack) throw Error("Choose a published unit.");
      if (data.type==="download") {
        await stage(pack,await caches.keys(),send);
        for (const path of units[data.unit].lessons) await caches.delete(lessons.get(path).recent.name);
      } else await caches.delete(pack.name);
      break;
    }
    case "clear":
      for (const name of await caches.keys()) {
        if (bundles.get(keyOf(name))?.name===name && name!==shell.name) await caches.delete(name);
      }
      break;
    case "refresh":
      await stage(shell,await caches.keys());
      await self.registration.update();
      break;
    default: throw Error("Unknown offline action.");
  }
  return status();
}

self.addEventListener("message",event=>{
  const port = event.ports[0];
  if (!port || !event.source?.url || !route(event.source.url)) return;
  const send = message=>port.postMessage(message);
  event.waitUntil(schedule(()=>action(event.data,send)).then(send,err=>send({
    ok:false,error:err.name==="QuotaExceededError" ? "Not enough device storage. Remove a download and try again."
      : err instanceof TypeError ? "Could not connect. Check your network and try again." : err.message
  })));
});
