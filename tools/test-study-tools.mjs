// Exercise the student controls in Chrome, including the pre-existing ML pages.
// Use the same PUPPETEER_MODULE and CHROME_BIN settings as test-portal.mjs.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {existsSync, readFileSync} from "node:fs";
import {extname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = fileURLToPath(new URL("../", import.meta.url));
const base = "https://portal.invalid/academic-portal/";
const records = JSON.parse(readFileSync(resolve(root, "assets/search-index.json"), "utf8")).records;
const files = new Set(execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  {cwd:root, encoding:"utf8"}).split("\0"));
const types = {".js":"application/javascript", ".css":"text/css", ".html":"text/html; charset=utf-8",
  ".json":"application/json", ".jpg":"image/jpeg", ".png":"image/png", ".svg":"image/svg+xml",
  ".webp":"image/webp", ".woff2":"font/woff2", ".ico":"image/x-icon"};
const browser = await puppeteer.launch({headless:true, pipe:true, executablePath:process.env.CHROME_BIN,
  args:["--disable-background-networking", "--disable-sync", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND"]});
const errors = [];
const expectedDialogs = new WeakMap();
const math = "Discrete Mathematics/Unit II/L03_truth-tables.html";
const first = "Discrete Mathematics/Unit I/L01_motivation.html";
const bar = "portal-lesson >>> ";
const modal = "portal-study >>> ";
const note = modal + "textarea";
const local = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const open = (page, path) => page.goto(base + path, {waitUntil:"load"});
const press = (page, selector) => page.viewport().hasTouch ? page.tap(selector) : page.click(selector);
const href = (page, selector) => page.$eval(selector, a => decodeURIComponent(a.href));
const wait = (page, fn, ...args) => page.waitForFunction(fn, {polling:75}, ...args);
const toggle = field => 'button[data-field="' + field + '"]';
const visible = (page, selector) => page.waitForSelector(selector, {visible:true});
const noteValue = page => page.$eval(note, n => n.value);

async function tab(context, width = 1280) {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({width, height:800, isMobile:width < 700, hasTouch:width < 700});
  await page.setRequestInterception(true);
  page.on("request", request => {
    // Use a fresh browser profile and serve only files in the local checkout.
    if (!request.url().startsWith(base)) return request.abort();
    const path = decodeURIComponent(request.url().slice(base.length).split(/[?#]/)[0]);
    const file = resolve(root, path);
    if (!files.has(path) || !types[extname(path)] || !existsSync(file)) {
      errors.push("Missing asset " + path);
      return request.respond({status:404});
    }
    return request.respond({contentType:types[extname(path)], body:readFileSync(file)});
  });
  page.on("pageerror", error => errors.push(page.url() + " " + error.message));
  page.on("dialog", async dialog => {
    const expected = expectedDialogs.get(page);
    if (expected) {
      expectedDialogs.delete(page);
      if (expected.answer) await dialog.accept();
      else await dialog.dismiss();
      expected.resolve(dialog.message());
    } else {
      errors.push(page.url() + " unexpected dialog " + dialog.message());
      await dialog.dismiss();
    }
  });
  return page;
}

async function test(name, run) {
  const context = await browser.createBrowserContext();
  const before = errors.length;
  try {
    await run(context);
    assert.equal(errors.length, before, errors.slice(before).join("\n"));
    console.log("PASS", name);
  } catch (error) {
    console.error("FAIL", name, error.stack);
    errors.push(name + " — " + error.message);
  } finally {
    await context.close();
  }
}

async function respond(page, action, answer, expected) {
  let timer;
  const message = new Promise(resolve => {
    expectedDialogs.set(page, {answer, resolve});
    timer = setTimeout(() => resolve("No confirmation appeared"), 6000);
  });
  try {
    await action();
    assert.match(await message, expected);
  } finally {
    clearTimeout(timer);
    expectedDialogs.delete(page);
  }
}

async function flags(page, prefix, expected) {
  const actual = await page.$$eval(prefix + "button[aria-pressed][data-field]", buttons =>
    Object.fromEntries(buttons.map(b => [b.dataset.field, b.getAttribute("aria-pressed") === "true"])));
  assert.deepEqual(actual, {done:false, bookmark:false, review:false, ...expected});
}

async function summary(page, completed, items) {
  await wait(page, n => document.querySelector(".learn-summary progress")?.value === n, completed);
  assert.equal(await page.$eval(".learn-summary progress", p => p.max), items);
}

async function guides(context) {
  const page = await tab(context, 320);
  const guides = records.filter(r => r.k === "Course");
  assert.equal(guides.length, 12);
  const ids = new Set();
  for (const {url} of guides) {
    await open(page, url);
    const folder = url.slice(0, -"index.html".length);
    const items = records.filter(r => r.url.startsWith(folder) && r.url !== url && r.url.endsWith(".html"));
    await summary(page, 0, items.length);
    const state = await page.$eval(".learn-summary", row => ({
      resumeHidden:row.querySelector("a").hidden,
      links:[...row.querySelectorAll("a")].filter(a => !a.hidden).map(a => [a.textContent, a.href]),
      fits:row.scrollWidth <= row.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1
    }));
    assert.ok(state.resumeHidden && state.fits, url);
    assert.deepEqual(state.links.map(([name]) => name), ["Roadmap","Revision","Saved"], url);
    const id = new URL(state.links[0][1]).searchParams.get("course");
    assert.ok(id && !ids.has(id), url);
    ids.add(id);
    for (const [label, link] of state.links) {
      const target = new URL(link);
      assert.equal(target.origin + target.pathname, base + "learning.html");
      assert.equal(target.searchParams.get("course"), id);
      assert.equal(target.searchParams.get("view") || "roadmap", label.toLowerCase());
    }
  }
}

async function mathAndHome(context) {
  const page = await tab(context, 390);
  await open(page, "index.html");
  assert.equal(await href(page, "#my-learning"), base + "learning.html");
  assert.equal(new URL(await href(page, "#home-revision")).searchParams.get("unit"), "1");
  const selected = await page.$eval("#lecture-picker", (s, file) =>
    [...s.options].find(o => decodeURIComponent(o.value) === file).value, math);
  await page.select("#lecture-picker", selected);
  const revision = new URL(await href(page, "#home-revision"));
  const ask = new URL(await href(page,"#home-companion"));
  assert.equal(ask.searchParams.get("view"),"companion");
  assert.equal(ask.searchParams.get("unit"),"2");
  assert.equal(ask.searchParams.get("lesson"),"2");
  assert.deepEqual(Object.fromEntries(revision.searchParams), {course:"math", unit:"2", view:"revision"});
  await Promise.all([page.waitForNavigation(), press(page, "#study-open")]);
  assert.equal(decodeURIComponent(page.url()), base + math);
  const row = ".learn-tools ";
  assert.equal(await href(page, row + "a"), revision.href);
  assert.equal(await href(page, row + 'a[href*="view=companion"]'), ask.href);
  await flags(page, row, {});
  for (const field of ["bookmark","review"]) await press(page, row + toggle(field));
  await flags(page, row, {bookmark:true, review:true});
  await press(page, row + toggle("done"));
  await press(page, row + toggle("bookmark"));
  await page.reload();
  await flags(page, row, {done:true, review:true});
  await press(page, row + toggle("note"));
  assert.equal(await page.$eval("portal-study", host => host.shadowRoot.activeElement.id), "personal-note");
  await page.keyboard.type("Review the converse.");
  await press(page, modal + "#save");
  await press(page, modal + "#close");
  await wait(page, () => !document.querySelector("portal-study"));
  await open(page, "Discrete Mathematics/index.html");
  await summary(page, 1, 45);
  assert.equal(await href(page, ".learn-summary a"), base + math);
  await open(page, "index.html");
  assert.equal(await page.$eval(".learn-home-count", n => n.textContent), "1/45");
  assert.equal(await href(page, "#study-open"), base + math);
  assert.equal(await href(page, "#home-revision"), revision.href);
  await press(page, "#forget-lecture");
  assert.equal(await local(page, "portal-last-CSEG2006"), null);
  assert.equal(await href(page, "#study-open"), base + first);
  assert.equal(new URL(await href(page, "#home-revision")).searchParams.get("unit"), "1");
  assert.equal(await page.$eval(".learn-home-count", n => n.textContent), "1/45");
  const second = await tab(context);
  await open(second, math);
  await wait(page, () => new URL(document.querySelector("#home-revision").href).searchParams.get("unit") === "2");
  assert.equal(await href(page, "#study-open"), base + math);
  await second.close();
  await page.bringToFront();
  await open(page, math);
  await flags(page, row, {done:true, review:true});
  await press(page, ".learn-end");
  assert.equal(await noteValue(page), "Review the converse.");
  await press(page, modal + toggle("done"));
  await flags(page, row, {review:true});
}

async function activeCourses(context) {
  const page = await tab(context, 320);
  await open(page, "index.html");
  const cards = ".study__course[data-course]";
  assert.deepEqual(await page.$$eval(cards, nodes => nodes.map(n => n.dataset.course)), ["math","dsa"]);
  await visible(page, '.study__course[data-course="math"] #lecture-picker');
  await visible(page, '.study__course[data-course="dsa"] #dsa-lecture-picker');
  const picker = "#dsa-lecture-picker";
  const options = await page.$$eval(picker + " option", nodes => nodes.map(n => n.value));
  const paths = options.map(decodeURIComponent);
  assert.equal(paths.length, 70);
  assert.equal(new Set(paths).size, 70);
  assert.equal(paths[0], "Data Structures and Algorithms/Unit I/L01_choice.html");
  assert.equal(paths[59], "Data Structures and Algorithms/Unit VI/L60_comparison-bound.html");
  assert.equal(paths[69], "Data Structures and Algorithms/Unit VI/Lab10.html");
  assert.ok(!paths.some(p=>/\/(Arrays|StacksQueues|AlgorithmDesign)\.html$/.test(p)));
  assert.equal(new URL(await href(page, "#dsa-my-learning")).searchParams.get("course"), "dsa");
  const unit = base + "learning.html?course=dsa&unit=";
  for (const [i,u,lesson] of [[0,1,1],[12,2,1],[22,3,1],[32,4,1],[42,5,1],[52,6,1],[60,1,13],[69,6,10]]) {
    await page.select(picker, options[i]);
    assert.equal(await href(page, "#dsa-study-open"), base + paths[i]);
    assert.equal(await href(page, "#dsa-study-practice"), base + paths[i] + "#practice");
    assert.equal(await href(page, "#dsa-home-revision"), unit + u + "&view=revision");
    assert.equal(await href(page, "#dsa-home-companion"), unit + u + "&view=companion&lesson=" + lesson);
    assert.equal(await href(page, "#study-open"), base + first);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1), paths[i] + " overflows on mobile");
  }
  assert.equal(await local(page, "portal-last-dsa"), null, "Selecting a topic is not a visit");
  await Promise.all([page.waitForNavigation(), press(page, "#dsa-study-practice")]);
  assert.equal(decodeURIComponent(page.url()), base + paths[69] + "#practice");
  await visible(page, "#practice .exercise details");

  // A returning student can have a saved position in both courses.
  await page.evaluate((mathPath, dsaPath) => {
    localStorage.setItem("portal-last-CSEG2006", mathPath);
    localStorage.setItem("portal-last-dsa", dsaPath);
  }, math, paths[2]);
  await open(page, "index.html");
  await visible(page, "#forget-lecture");
  await visible(page, "#dsa-forget-lecture");
  assert.equal(await href(page, "#study-open"), base + math);
  assert.equal(await href(page, "#dsa-study-open"), base + paths[2]);
  assert.equal(await href(page, "#dsa-home-companion"), unit + "1&view=companion&lesson=3");
  await press(page, "#forget-lecture");
  assert.equal(await local(page, "portal-last-CSEG2006"), null);
  assert.equal(await local(page, "portal-last-dsa"), paths[2]);
  assert.equal(await href(page, "#dsa-study-open"), base + paths[2]);
  await open(page, math);
  await wait(page, path => localStorage.getItem("portal-last-CSEG2006") === path, math);
  await open(page, "index.html");
  await press(page, "#dsa-forget-lecture");
  assert.equal(await local(page, "portal-last-dsa"), null);
  assert.equal(await local(page, "portal-last-CSEG2006"), math);
  await page.reload();
  assert.equal(await href(page, "#dsa-study-open"), base + paths[0]);
  assert.equal(await href(page, "#study-open"), base + math);
}

async function notes(context) {
  const a = await tab(context);
  const b = await tab(context);
  for (const page of [a, b]) {
    await page.bringToFront();
    await open(page, math);
    await press(page, ".learn-tools " + toggle("note"));
  }
  const sample = "If p < q & q > r\n<span>literal text</span> ∀x";
  await a.bringToFront();
  await a.keyboard.sendCharacter(sample);
  await press(a, modal + "#save");
  await press(a, modal + toggle("bookmark"));
  await wait(b, () => document.querySelector("portal-study").shadowRoot
    .querySelector('[data-field="bookmark"]').getAttribute("aria-pressed") === "true");
  await b.bringToFront();
  await b.keyboard.sendCharacter("A draft in tab B");
  await respond(b, () => press(b, modal + "#save"), false, /another tab/i);
  assert.equal(await noteValue(b), "A draft in tab B");
  await respond(b, () => b.keyboard.press("Escape"), false, /discard/i);
  assert.equal(await noteValue(b), "A draft in tab B");
  await respond(b, () => press(b, modal + "nav a"), false, /without saving/i);
  assert.equal(decodeURIComponent(b.url()), base + math);
  await respond(b, () => press(b, modal + "#close"), true, /discard/i);
  await wait(b, () => !document.querySelector("portal-study"));
  await press(b, ".learn-tools " + toggle("note"));
  assert.equal(await noteValue(b), sample);
  await b.$eval(note, n => n.select());
  await b.keyboard.sendCharacter("Final note");
  await press(b, modal + "#save");
  await b.reload();
  await press(b, ".learn-tools " + toggle("note"));
  assert.equal(await noteValue(b), "Final note");
  const remove = () => press(b, modal + "footer button:last-child");
  await respond(b, remove, false, /delete/i);
  assert.equal(await noteValue(b), "Final note");
  await respond(b, remove, true, /delete/i);
  assert.equal(await noteValue(b), "");
  await b.reload();
  await flags(b, ".learn-tools ", {bookmark:true});
  assert.equal(await b.$eval('.learn-tools [data-field="note"]', n => n.dataset.saved), "false");
}

async function unavailable(context) {
  const page = await tab(context);
  await page.evaluateOnNewDocument(() => Object.defineProperty(window, "localStorage", {
    get() { throw new DOMException("Local storage blocked", "SecurityError"); }
  }));
  await open(page, math);
  await press(page, ".learn-tools " + toggle("done"));
  await flags(page, ".learn-tools ", {});
  assert.match(await page.$eval(".learn-tools .learn-status", n => n.textContent), /could not save/i);
  await press(page, ".learn-tools " + toggle("note"));
  await page.keyboard.type("Keep this draft");
  await press(page, modal + "#save");
  assert.match(await page.$eval(modal + ".learn-status", n => n.textContent), /could not save/i);
  assert.equal(await noteValue(page), "Keep this draft");
  await respond(page, () => press(page, modal + "#close"), true, /discard/i);
  await open(page, "Discrete Mathematics/index.html");
  await summary(page, 0, 45);
  await open(page, "index.html");
  assert.equal(await href(page, "#study-open"), base + first);
}

async function mlPhase(context, phase) {
  const a = phase === "A";
  const key = a ? "mlc-done" : "mlcB-done";
  const other = a ? "mlcB-done" : "mlc-done";
  const folder = "Machine Learning Foundations/";
  const nested = folder + "ML-Foundations-Phase" + phase + "/";
  const slug = a ? "01-what-a-function-is" : "01-the-learning-problem";
  const guide = await tab(context);
  const index = await tab(context);
  const lesson = await tab(context);
  await open(guide, folder + "index.html");
  await guide.evaluate((k, s, second) => {
    // Existing students may have saved arbitrary non-boolean truthy values.
    localStorage.setItem(k, JSON.stringify({[s]:1, "previously-saved":1}));
    localStorage.setItem(second, JSON.stringify({"untouched":1}));
  }, key, slug, other);
  await open(index, nested + "index.html");
  await open(lesson, nested + slug + ".html");
  const original = () => lesson.$eval("#donebtn", b => b.disabled);
  const check = async n => {
    await summary(guide, n, 26);
    await wait(index, value => Number(document.getElementById("s-done")?.textContent) === value, n);
    assert.equal(await index.$$eval(".lcard.done", nodes => nodes.length), n);
  };
  await guide.reload();
  await check(1);
  await lesson.bringToFront();
  assert.equal(await original(), true);
  await press(lesson, bar + "#study-tools");
  await flags(lesson, modal, {done:true});
  await press(lesson, modal + toggle("review"));
  await press(lesson, modal + toggle("done"));
  assert.equal(await original(), false);
  await check(0);
  assert.deepEqual(JSON.parse(await local(lesson, key)), {"previously-saved":1});
  await press(lesson, modal + "#close");
  await press(lesson, "#donebtn");
  await check(1);
  await press(lesson, bar + "#study-tools");
  await flags(lesson, modal, {done:true, review:true});
  await press(lesson, modal + toggle("done"));
  await press(lesson, modal + toggle("done"));
  await check(1);
  await index.bringToFront();
  await press(index, 'button[onclick="resetProgress()"]');
  await check(0);
  await wait(lesson, () => !document.querySelector("#donebtn").disabled);
  await flags(lesson, modal, {review:true});
  assert.equal(await local(lesson, key), null);
  assert.deepEqual(JSON.parse(await local(lesson, other)), {untouched:1});
}

async function legacyReaders(context) {
  const page = await tab(context, 320);
  const cases = [
    ["DevOps Automation/Unit I/DA_Unit1_L01_Software_Delivery_Pipeline.html", "automation"],
    ["Research Methodology/Unit V/CSEG3060_Unit5_L2_The_Patenting_Process.html", "research"],
    ["Python Programming/Uni-II/lecture-3.html", "python"],
    ["C Programming/lecture-7.html", "c"],
    ["Database Systems/lab-1.html", "database"],
    ["Modeling and Simulation/Unit II/MS_Unit2_Notes.html", "simulation"]
  ];
  for (const [path, course] of cases) {
    await open(page, path);
    const menu = bar + 'button[aria-controls="options"]';
    await press(page, menu);
    await visible(page, bar + "#options a");
    await press(page, bar + "#study-tools");
    await visible(page, modal + "dialog");
    assert.equal(await page.$eval(menu, b => b.getAttribute("aria-expanded")), "false");
    await flags(page, modal, {});
    assert.ok(await page.$eval(modal + "dialog", d => {
      const rect = d.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth + 1 && d.scrollWidth <= d.clientWidth + 1;
    }), "Study dialog overflows on " + path);
    const nav = await page.$$eval(modal + "nav a", links => links.map(a => {
      const query = new URL(a.href).searchParams;
      return [query.get("course"), query.get("view") || "roadmap"];
    }));
    assert.deepEqual(nav, ["roadmap","revision","saved"].map(view => [course,view]));
    const start = page.url();
    await press(page, note);
    await page.keyboard.type("notes on data");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    assert.equal(page.url(), start, "Typing changed slides on " + path);
    assert.equal(await noteValue(page), "notes on data");
    await page.emulateMediaType("print");
    assert.equal(await page.$eval(note, el => el.getClientRects().length), 0, "Printed personal draft on " + path);
    await page.emulateMediaType("screen");
    assert.equal(await noteValue(page), "notes on data");
    await press(page, modal + "#save");
    await press(page, modal + toggle("done"));
    await press(page, modal + toggle("bookmark"));
    await page.keyboard.press("Escape");
    await wait(page, () => !document.querySelector("portal-study"));
    if (course === "automation" || course === "research") {
      // Re-enter the slide. The course bar intentionally owns its own keys.
      await press(page, ".slide.active h1");
      await page.keyboard.press("ArrowRight");
      await wait(page, () => location.hash === "#s2");
    }
    await open(page, path.split("/")[0] + "/index.html");
    assert.equal(await page.$eval(".learn-summary progress", n => n.value), 1);
    assert.equal(await href(page, ".learn-summary a"), base + path);
    await Promise.all([page.waitForNavigation(), press(page, ".learn-summary a")]);
    await press(page, bar + "#study-tools");
    await flags(page, modal, {done:true, bookmark:true});
    assert.equal(await noteValue(page), "notes on data");
  }
}

async function savedWork(context) {
  const page = await tab(context, 360);
  const pick = field => press(page, ".learn-row:first-child " + toggle(field));
  const text = selector => page.$eval(selector, node => node.innerText);
  const nav = selector => Promise.all([page.waitForNavigation(), press(page, selector)]);
  const select = (selector, value) => Promise.all([page.waitForNavigation(), page.select(selector, value)]);
  const rows = () => page.$$eval(".learn-row", list => list.length);
  await open(page, "index.html");
  await nav("#my-learning");
  assert.equal(await href(page, ".learn-item-title"), base + first);
  await pick("done");
  assert.equal(await text(".learn-progress span"), "1 of 45 complete");
  assert.equal(await page.$eval(".learn-progress progress", p => p.value), 1);
  assert.equal(await page.$eval('.learn-step[aria-current="step"]', a => a.dataset.complete), "true");
  const unit2 = await page.$eval(".learn-unit-picker option:nth-child(2)", o => o.value);
  await select(".learn-unit-picker", unit2);
  assert.equal(await rows(), 6);
  await pick("bookmark");
  await press(page, ".learn-row:nth-child(2) " + toggle("review"));
  await press(page, ".learn-row:nth-child(3) " + toggle("note"));
  const personal = '<img alt="private"> ' + "a".repeat(250);
  await page.$eval(note, (el, value) => { el.value = value; }, personal);
  await press(page, modal + "#save");
  await press(page, modal + "#close");
  await nav('.learn-tabs a[href*="view=saved"]');
  assert.equal(await rows(), 3);
  assert.equal(await text(".learn-personal"), personal);
  assert.equal(await page.$(".learn-personal img"), null);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  for (const field of ["bookmark","review","note"]) {
    await page.select(".learn-filters select", field);
    assert.equal(await rows(), 1);
    if (field === "review") assert.equal(await href(page, ".learn-item-title"), base + math);
  }
  await pick("note");
  await page.$eval(note, n => {n.value = "A revised note";});
  await press(page, modal + "#save");
  await page.keyboard.press("Escape");
  await wait(page, () => !document.querySelector("portal-study"));
  assert.equal(await text(".learn-personal"), "A revised note");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.field), "note");
  await nav('.learn-tabs a:first-child');
  await select(".learn-select select", "python");
  await pick("bookmark");
  await nav('.learn-tabs a[href*="view=saved"]');
  assert.equal(await rows(), 1);
  await press(page, '.learn-filters input');
  assert.equal(await rows(), 4);
  await page.select(".learn-filters select","bookmark");
  await pick("bookmark");
  assert.equal(await rows(), 1);
  assert.match(await href(page, ".learn-item-title"), /Python Programming/);
  await page.reload();
  await wait(page, () => document.querySelectorAll(".learn-row").length === 1);
  await page.emulateMediaType("print");
  assert.equal(await page.$eval(".learn-saved", el => getComputedStyle(el).display), "none");
}

async function roadmap(context) {
  const page = await tab(context);
  await open(page, "learning.html?course=unknown&unit=300&view=__proto__");
  const published = await page.evaluate(() => window.portalCourses.map(c => ({
    id:c.id, units:c.units.map(u => u.items.map(i => i.path))
  })));
  const seen = new Set();
  for (const c of published) {
    for (const [index, paths] of c.units.entries()) {
      await open(page, "learning.html?course=" + c.id + "&unit=" + (index+1));
      const check = await page.evaluate(() => ({
        actual:[...document.querySelectorAll(".learn-item-title")].map(a => decodeURIComponent(a.href)),
        progress:[...document.querySelectorAll(".learn-step")].map(n => n.querySelector(".learn-caption span:last-child").textContent),
        practice:document.querySelector(".learn-links a:last-child").href,
        before:document.querySelector(".learn-requires span").textContent,
        dependencies:[...document.querySelectorAll(".learn-requires a")].map(a => a.href),
        empty:!!document.querySelector(".learn-empty"),
        fits:document.documentElement.scrollWidth <= innerWidth + 1
      }));
      assert.deepEqual(check.actual, paths.map(p => base + p));
      assert.deepEqual(check.progress, c.units.map(u => u.length ? "0/" + u.length : "Syllabus"));
      assert.equal(check.empty, paths.length === 0);
      for (const prior of check.dependencies) {
        const params = new URL(prior).searchParams;
        assert.equal(params.get("course"), c.id);
        assert.ok(Number(params.get("unit")) >= 1 && Number(params.get("unit")) < index + 1);
      }
      assert.ok(check.fits && check.before.trim() && check.practice.endsWith("view=revision#practice"));
      for (const path of paths) {
        assert.ok(!seen.has(path), path);
        seen.add(path);
      }
    }
  }
  const folders = records.filter(r => r.k === "Course").map(r => r.url.replace(/index\.html$/, ""));
  const items = records.filter(r => r.k !== "Course" && r.url.endsWith(".html") &&
    folders.some(folder => r.url.startsWith(folder)));
  assert.deepEqual(seen, new Set(items.map(r => r.url)));
  console.log(published.length + " courses, " + published.flatMap(c => c.units).length + " units and " + seen.size + " unique resources");
}

try {
  await test("all 12 public course guides and their roadmap, revision and saved links", guides);
  await test("home, independent flags, progress, notes and forgetting the last visit", mathAndHome);
  await test("mobile active courses, DSA study links and independent resume and forget", activeCourses);
  await test("cross-tab updates, local notes, conflicts, cancellation, editing and deletion", notes);
  await test("blocked storage keeps drafts visible and avoids false saved state", unavailable);
  for (const phase of ["A", "B"]) {
    await test("ML Phase " + phase + " legacy completion, two-way updates and scoped reset",
      context => mlPhase(context, phase));
  }
  await test("mobile standalone readers, menu, typing isolation and course resume", legacyReaders);
  await test("saved lists, filters, private notes, unit progress and course switching", savedWork);
  await test("every unit roadmap matches the published resources", roadmap);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
