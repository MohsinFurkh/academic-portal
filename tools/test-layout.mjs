// Offline public-page layout audit. Run node tools/test-layout.mjs [320 390 768].
// Set CHROME_BIN and PUPPETEER_MODULE if using local Chrome/Puppeteer installs.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const widths = [...new Set(process.argv.length > 2 ? process.argv.slice(2).map(Number) : [320, 390, 768])];
if (!widths.every(w => Number.isSafeInteger(w) && w > 0 && w <= 10000)) {
  throw new Error("Expected one or more viewport widths in CSS pixels, e.g. 320 390 768");
}
const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = fileURLToPath(new URL("../", import.meta.url));
const base = "https://portal.invalid/academic-portal/";
const files = new Set(execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { cwd: root, encoding: "utf8" }).split("\0").filter(path =>
    path && lstatSync(resolve(root, path), { throwIfNoEntry: false })?.isFile()));
const pages = [...files].filter(path => /\.html?$/i.test(path) &&
  (path === "quiz/index.html" || !/^(assignment|exam|quiz|tools|Claude outputs|\.[^/]+)\//.test(path))).sort();
if (!pages.length) throw new Error("No public HTML pages found");
const mime = { ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".gif": "image/gif",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".ico": "image/x-icon" };

async function serve(request) {
  // Nothing is forwarded to a network, including API calls and external fonts.
  if (!request.url().startsWith(base)) return request.abort();
  let path = decodeURIComponent(request.url().slice(base.length).split(/[?#]/)[0]);
  if (!path || path.endsWith("/")) path += "index.html";
  const contentType = mime[extname(path).toLowerCase()];
  if (!contentType || !files.has(path)) return request.respond({ status: 404 });
  return request.respond({ contentType, body: readFileSync(resolve(root, path)) });
}

// Runs in Chrome. Overflow inside a scrollable table or code block is fine.
// Check the document itself and the viewport the browser actually used.
async function measure(width) {
  // Let locally typeset equations and deferred rendering settle. Missing
  // third-party resources must not stall the audit.
  const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
  await Promise.race([Promise.allSettled([document.fonts.ready, window.MathJax?.startup?.promise]), settle(1500)]);
  const doc = document.documentElement;
  const read = () => ({
    scroll: doc.scrollWidth, client: doc.clientWidth, scale: window.visualViewport?.scale ?? 1,
  });
  const bad = m => m.scroll > m.client + 1 || m.client > width + 1 || m.scale < 0.99;
  await settle(65);
  let size = read();
  if (bad(size)) {
    // Slide-in transitions can temporarily extend the root. Recheck only
    // suspected failures once the entrance animations have had time to finish.
    await settle(Math.max(0, 1350 - performance.now()));
    size = read();
  }
  const suspects = [];
  // Root overflow alone can miss a deck collapsed by a flex row, and a
  // missing or covered course bar. Also test the portal dropdown hit area.
  if (doc.dataset.reader) {
    const bar = document.querySelector("portal-lesson");
    const button = bar?.shadowRoot?.querySelector("button");
    if (!button) suspects.push("missing course bar");
    else {
      const hit = el => {
        const box = el.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === bar;
      };
      if (!hit(button)) suspects.push("unreachable course menu");
      button.click();
      if (!hit(bar.shadowRoot.querySelector("#options a"))) suspects.push("covered dropdown");
      button.click();
    }
    for (const deck of document.querySelectorAll("body > :is(.presentation, .presentation-container, .deck)")) {
      if (deck.clientWidth < Math.min(240, width * 0.7)) suspects.push("collapsed slide deck");
    }
  }
  if (!bad(size) && !suspects.length) return null;

  for (const node of document.querySelectorAll("body *")) {
    const rect = node.getBoundingClientRect();
    if (rect.right <= size.client + 1 || !rect.height || getComputedStyle(node).visibility === "hidden") continue;
    let clipped = false;
    for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== "visible" && p.getBoundingClientRect().right <= size.client + 1) {
        clipped = true;
        break;
      }
    }
    if (clipped) continue;
    const label = node.localName + (node.id ? "#" + node.id : [...node.classList].slice(0, 2).map(c => "." + c).join(""));
    if (!suspects.includes(label)) suspects.push(label);
    if (suspects.length === 3) break;
  }
  return { ...size, suspects };
}

const browser = await puppeteer.launch({ headless: true, pipe: true, executablePath: process.env.CHROME_BIN,
  args: ["--disable-background-networking", "--disable-sync", "--disable-component-update",
    "--disable-extensions", "--host-resolver-rules=MAP * ~NOTFOUND"] });
const failed = new Set();
let errors = 0;
try {
  console.log(`Checking ${pages.length} public pages at ${widths.join(", ")} CSS px (${await browser.version()}, offline)`);
  const workers = await Promise.all(Array.from({ length: Math.min(4, pages.length) }, async () => {
    // Chrome suspends entrance animations in background tabs. Give each
    // worker its own visible window and isolated storage.
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on("request", request => serve(request).catch(() => request.abort().catch(() => {})));
    page.on("dialog", dialog => dialog.dismiss().catch(() => {}));
    return page;
  }));
  for (const width of widths) {
    let next = 0, overflow = 0, zoom = 0, failures = 0;
    await Promise.all(workers.map(async page => {
      await page.setViewport({ width, height: width < 390 ? 720 : width < 768 ? 844 : 1024,
        deviceScaleFactor: 1, isMobile: width < 1000, hasTouch: width < 1000 });
      while (next < pages.length) {
        const file = pages[next++];
        try {
          const url = base + file.split("/").map(encodeURIComponent).join("/");
          const response = await page.goto(url, { waitUntil: "load", timeout: 12000 });
          if (!response?.ok()) throw new Error("HTTP " + response?.status());
          // A zero-delay redirect replaces the document after the first load.
          // Verify its destination and measure the page a bookmarked URL opens.
          const redirect = readFileSync(resolve(root, file), "utf8")
            .match(/<meta http-equiv="refresh" content="0; url=([^"]+)"/i);
          if (redirect) {
            const target = new URL(redirect[1], url).href;
            if (!target.startsWith(base)) throw new Error("Unexpected external redirect");
            await page.waitForFunction(expected => location.href === expected &&
              document.readyState === "complete", {timeout:6000}, target);
          }
          const result = await page.evaluate(measure, width);
          if (!result) continue;
          const { scroll, client, scale, suspects } = result;
          const reasons = [];
          if (scroll > client + 1) { overflow++; reasons.push(`document ${scroll} > ${client}px`); }
          if (client > width + 1 || scale < 0.99) { zoom++; reasons.push(`viewport ${client}px, scale ${scale.toFixed(2)}`); }
          if (suspects.length) reasons.push(suspects.join(", "));
          console.error(`FAIL ${width}px  ${file}  (${reasons.join(" · ")})`);
        } catch (error) {
          errors++;
          console.error(`ERROR ${width}px  ${file}  ${error.message.split("\n")[0]}`);
        }
        failures++;
        failed.add(file);
      }
    }));
    console.log(`${width}px  ${pages.length - failures}/${pages.length} passed, ${overflow} overflow, ${zoom} zoomed out`);
  }
  console.log(`${pages.length * widths.length} layouts checked, ${failed.size} distinct pages failed, ${errors} load/measurement errors`);
  if (failed.size) process.exitCode = 1;
} finally {
  await browser.close();
}
