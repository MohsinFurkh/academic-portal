// Shared browser fixtures for the faculty tests. Serve the real portal modules
// and local Firebase SDK in a fresh profile. Only the loopback emulator can
// receive network traffic. The actual project config and auth are never loaded.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {resolve, extname} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "http://127.0.0.1:18161";
const portal = origin + "/academic-portal/";
const sdk = "https://www.gstatic.com/firebasejs/10.12.0/";
const faculty = readFileSync(resolve(root, "firestore.rules"), "utf8").match(/in \['([^']+@[^']+)'\]/)[1];
const mime = {".mjs":"application/javascript", ".js":"application/javascript", ".html":"text/html",
  ".css":"text/css", ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg", ".json":"application/json"};

const authStub = `
  export const browserSessionPersistence = "tab";
  export function initializeAuth(app, opts) {
    if (app.name !== "faculty" || opts.persistence !== browserSessionPersistence)
      throw Error("Expected an isolated faculty session");
    return window.test.auth;
  }
  export function onAuthStateChanged(auth, cb) {
    auth.callback = cb;
    setTimeout(() => cb(auth.currentUser), 0);
    return () => { auth.callback = null; };
  }
  export async function signInWithEmailAndPassword(auth, email, password) {
    const user = window.test.user;
    if (!user || user.email !== email || password !== "test-password")
      throw Object.assign(Error("Synthetic sign-in failed"), {code:"auth/invalid-credential"});
    sessionStorage.setItem("fake-login", "yes");
    auth.currentUser = user;
    auth.callback?.(user);
    return {user};
  }
  export async function signOut(auth) {
    sessionStorage.setItem("fake-login", "no");
    auth.currentUser = null;
    auth.callback?.(null);
  }
`;

function config(role, run, signedIn) {
  const admin = role === "faculty" || role === "colleague";
  const user = role === "guest" ? null : {uid:run + role, email:admin ? faculty : role + "@example.test"};
  const token = user && {sub:user.uid, email:user.email, firebase:{sign_in_provider:"password"}};
  // Preconfigure the same named app that sources.mjs retrieves. The database
  // identity is fixed per browser context, independently of the mock UI gate.
  return `
    import {initializeApp} from "${sdk}firebase-app.js";
    import * as F from "${sdk}firebase-firestore.js";
    export const app = initializeApp({projectId:"demo-portal-phase1"});
    const named = initializeApp(app.options,"faculty");
    export const db = F.initializeFirestore(named,{experimentalForceLongPolling:true});
    F.connectFirestoreEmulator(db,"127.0.0.1",18161,${JSON.stringify(token ? {mockUserToken:token} : {})});
    const user = ${JSON.stringify(user)};
    const loggedIn = (sessionStorage.getItem("fake-login") ?? "${signedIn ? "yes" : "no"}") === "yes";
    window.test = {db,F,user,auth:{currentUser:loggedIn ? user : null}};
    export const isAdminUser = u => u?.email === ${JSON.stringify(faculty)};
  `;
}

export async function createHarness() {
  const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
  const dir = process.env.PORTAL_SDK_DIR;
  assert(dir, "Set PORTAL_SDK_DIR to the local Firebase SDK folder, as described in README.md");
  const scripts = new Map(["firebase-app.js","firebase-firestore.js"].map(name =>
    [sdk + name, readFileSync(resolve(dir, name))]));
  scripts.set(sdk + "firebase-auth.js", authStub);
  const files = new Set(execFileSync("git",["ls-files","--cached","--others","--exclude-standard","-z"],
    {cwd:root,encoding:"utf8"}).split("\0"));
  const run = "faculty" + Date.now() + "x" + process.pid;
  const errors = [];
  const browser = await puppeteer.launch({headless:true, pipe:true, executablePath:process.env.CHROME_BIN,
    args:["--disable-background-networking","--disable-sync","--disable-component-update",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});

  async function view(role, path, {width = 1300, height = 920, signedIn = true, dialogs = true} = {}) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.setViewport({width, height});
    page.on("pageerror", err => {errors.push(err.message); console.error(err.message);});
    if (dialogs) page.on("dialog", dialog => dialog.accept());
    await page.setRequestInterception(true);
    page.on("request", req => {
      const url = req.url();
      if (scripts.has(url)) return req.respond({contentType:"application/javascript",
        headers:{"Access-Control-Allow-Origin":"*"},body:scripts.get(url)});
      if (url === origin + "/favicon.ico") return req.respond({status:204});
      if (url.startsWith(portal)) {
        const file = decodeURIComponent(url.slice(portal.length).split(/[?#]/)[0]);
        if (file === "assets/firebase-config.js") return req.respond({
          contentType:"application/javascript",body:config(role,run,signedIn)});
        const type = mime[extname(file)];
        if (!type || !files.has(file)) return req.abort();
        return req.respond({contentType:type + "; charset=utf-8",body:readFileSync(resolve(root,file))});
      }
      if (url.startsWith(origin + "/google.firestore.v1.Firestore/") || url.startsWith(origin + "/v1/"))
        return req.continue();
      if (url.startsWith("blob:") || url.startsWith("data:")) return req.continue();
      return req.abort();
    });
    await page.goto(portal + path, {waitUntil:"domcontentloaded"});
    return page;
  }
  return {browser, view, errors, run, origin, portal, faculty};
}
