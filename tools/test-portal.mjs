// Offline browser checks. Run node tools/test-portal.mjs with Puppeteer installed,
// or set PUPPETEER_MODULE to its entry point and CHROME_BIN to a local Chrome.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = fileURLToPath(new URL("../", import.meta.url));
const portal = "https://portal.invalid/academic-portal/";
const files = new Set(execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { cwd: root, encoding: "utf8" }).split("\0"));
const mime = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8",
  ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml" };
const errors = [];
const browser = await puppeteer.launch({ headless: true, pipe: true, executablePath: process.env.CHROME_BIN,
  args: ["--disable-background-networking", "--disable-sync", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND"] });

async function localPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.setRequestInterception(true);
  page.on("request", async request => {
    // Only serve this checkout, even if an application tries to use a live service.
    if (!request.url().startsWith(portal)) return request.abort();
    const path = decodeURIComponent(request.url().slice(portal.length).split(/[?#]/)[0]);
    const type = mime[extname(path)];
    if (!type || !files.has(path)) {
      errors.push("Unresolved local request: " + path);
      return request.respond({ status: 404 });
    }
    return request.respond({ contentType: type, body: readFileSync(resolve(root, path)) });
  });
  page.on("pageerror", error => errors.push(page.url() + " " + error.message));
  return page;
}

async function verify(name, run) {
  // A visit in one scenario must not seed the next scenario's resume state.
  const context = await browser.createBrowserContext();
  const page = await localPage(context);
  try {
    await run(page);
    console.log("PASS", name);
  } catch (error) {
    errors.push(name + " — " + error.message);
    console.error("FAIL", name, error.message);
  } finally {
    await context.close();
  }
}

const open = (page, file = "index.html") => page.goto(portal + file, { waitUntil: "load" });
const focused = (page, selector) => page.evaluate(s => document.activeElement.matches(s), selector);
const attr = (page, selector, key) => page.$eval(selector, (el, k) => el.getAttribute(k), key);
async function fits(page) {
  const [actual, viewport] = await page.evaluate(() =>
    [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.ok(actual <= viewport + 1, page.url() + " overflows (" + actual + " > " + viewport + ")");
}

async function selftest(page, app) {
  await open(page, app + "/selftest.html");
  await page.waitForSelector("#summary.notice:is(.ok,.err), #summary .notice:is(.ok,.err)");
  const summary = await page.$eval("#summary", el => el.innerText.trim());
  assert.ok(await page.$("#summary.ok, #summary .ok"), summary);
  assert.match(summary, /\b[1-9]\d* (?:of \d+ )?checks passed/i);
  console.log(app, summary.split(".")[0]);
}

async function layout(page, width, height) {
  const mobile = width < 700;
  await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  await open(page);
  await fits(page);
  await page.focus(mobile ? ".nav-toggle" : ".theme-toggle");
  await page.keyboard.press("Tab");
  assert.ok(!await focused(page, "#masthead-search *"), "Closed drawer took keyboard focus");
  await search(page, "CSEG2006 truth tables");
  await page.waitForSelector(".hero__search .search__type", { visible: true });
  await fits(page);
  await page.keyboard.press("Escape");
  if (mobile) {
    await page.tap(".nav-toggle");
    await page.waitForSelector("#site-nav[data-open=true] a", { visible: true });
    await page.keyboard.press("Escape");
    assert.equal(await attr(page, ".nav-toggle", "aria-expanded"), "false");
    assert.ok(await focused(page, ".nav-toggle"), "Menu did not restore focus");
    await page.tap(".nav-toggle");
    await page.waitForSelector("#site-nav[data-open=true] a", { visible: true });
  }
  await Promise.all([page.waitForNavigation(), page.click('#site-nav a[href="about.html"]')]);
  assert.equal(page.url(), portal + "about.html");
  await fits(page);
  const initial = await attr(page, "html", "data-theme");
  await page.click(".theme-toggle");
  const changed = await attr(page, "html", "data-theme");
  assert.equal(changed, initial === "dark" ? "light" : "dark");
  await page.reload();
  assert.equal(await attr(page, "html", "data-theme"), changed);
  await page.keyboard.press("/");
  assert.ok(await focused(page, "#portal-search-nav"), "Slash did not focus the drawer");
  await page.keyboard.press("Escape");
  assert.equal(await attr(page, ".search-toggle", "aria-expanded"), "false");
  assert.ok(await focused(page, ".search-toggle"), "Escape did not restore focus");
  for (const file of ["Discrete Mathematics/index.html", "Discrete Mathematics/Unit I/L01_motivation.html",
    "Machine Learning Foundations/index.html", "Research Methodology/index.html", "Python Programming/index.html"]) {
    await open(page, file);
    await fits(page);
  }
}

const readHits = (page, panel) => page.$$eval(panel + " .search__hit", (links, base) =>
  links.map(a => decodeURIComponent(a.href.slice(base.length))), portal);

async function search(page, query, field = "#portal-search-hero") {
  const panel = "#" + await attr(page, field, "aria-controls");
  await page.focus(field);
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.sendCharacter(query);
  await page.waitForFunction(s => {
    const panel = document.querySelector(s);
    return panel.querySelector(".search__hit") || /no matches|unavailable|could not load/i.test(panel.textContent);
  }, {}, panel);
  return readHits(page, panel);
}

const truth = "Discrete Mathematics/Unit II/L03_truth-tables.html";
const first = "Discrete Mathematics/Unit I/L01_motivation.html";
const lastLecture = "portal-last-CSEG2006";

const activate = (page, selector) => page.viewport().hasTouch ? page.tap(selector) : page.click(selector);
async function follow(page, selector, expected) {
  await Promise.all([page.waitForNavigation(), activate(page, selector)]);
  assert.equal(decodeURIComponent(page.url()), portal + expected, selector + " landed on the wrong page");
  if (expected.includes("#")) {
    const hash = expected.slice(expected.indexOf("#"));
    // A matching URL can still leave the heading offscreen or behind a menu.
    await page.waitForFunction(id => {
      const target = document.querySelector(id + " h2");
      if (!target) return false;
      const r = target.getBoundingClientRect();
      return target.contains(document.elementFromPoint(r.left + 5, r.top + r.height / 2));
    }, {}, hash);
  }
}
async function selectTruth(page) {
  const option = await page.$eval("#lecture-picker", (el, file) =>
    Array.from(el.options).find(o => decodeURIComponent(o.value) === file)?.value, truth);
  assert.ok(option, "Truth tables is missing from the lecture picker");
  await page.select("#lecture-picker", option);
  assert.match(await page.$eval("#lecture-label", el => el.textContent), /Unit II .*Lecture 0?3/);
  assert.match(await page.$eval("#lecture-title", el => el.textContent), /truth tables/i);
}
async function studyState(page, file, resume = false) {
  const state = await page.evaluate(() => {
    const get = id => document.getElementById(id);
    return [decodeURIComponent(get("lecture-picker").value),
      decodeURIComponent(get("study-open").href), decodeURIComponent(get("study-practice").href),
      get("study-open").innerText.trim(), Boolean(get("forget-lecture").offsetWidth)];
  });
  assert.deepEqual(state, [file, portal + file, portal + file + "#practice",
    resume ? "Resume lecture" : "Start lecture", resume]);
}
async function studyHome(page, mobile) {
  await page.setViewport(mobile ? { width: 360, height: 800, isMobile: true, hasTouch: true }
    : { width: 1440, height: 900 });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await open(page);
  await studyState(page, first);
  assert.equal(await page.$eval("#courses", el => el.open), !mobile);
  if (mobile) {
    await page.tap("#courses summary");
    await page.waitForSelector("#courses[open] .library__course", { visible: true });
    await page.tap("#courses summary");
    assert.equal(await page.$eval("#courses", el => el.open), false);
  }
  for (const id of ["courses", "assessments"]) {
    if (mobile) await page.tap(".nav-toggle");
    await follow(page, `#site-nav a[href="#${id}"]`, "index.html#" + id);
    assert.equal(await attr(page, ".nav-toggle", "aria-expanded"), "false");
    if (id === "courses") assert.ok(await page.$("#courses[open] .library__course"));
  }
  for (const app of ["quiz", "exam", "assignment"]) {
    const path = app + "/index.html";
    await follow(page, `#assessments a[href="${path}"]`, path);
    await open(page);
  }
  await selectTruth(page);
  await studyState(page, truth);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), lastLecture), null);
  await follow(page, "#study-open", truth);
  await page.waitForFunction((key, file) => localStorage.getItem(key) === file, {}, lastLecture, truth);
  await follow(page, ".brand", "index.html");
  await studyState(page, truth, true);
  await follow(page, "#study-practice", truth + "#practice");
  await follow(page, ".brand", "index.html");
  await studyState(page, truth, true);
  await activate(page, "#forget-lecture");
  assert.ok(await focused(page, "#lecture-picker"));
  assert.equal(await page.evaluate(key => localStorage.getItem(key), lastLecture), null);
  await page.reload();
  await studyState(page, first);
}

async function storageFallback(page) {
  await open(page);
  for (const value of ["%not-a-path", "https://outside.invalid/", "Discrete Mathematics/removed.html"]) {
    await page.evaluate((key, path) => localStorage.setItem(key, path), lastLecture, value);
    await page.reload();
    await studyState(page, first);
  }
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage disabled", "SecurityError"); }
    });
  });
  await page.reload();
  await studyState(page, first);
  await selectTruth(page);
  await follow(page, "#study-open", truth);
  await follow(page, ".brand", "index.html");
  await studyState(page, first);
}

async function allPracticeLinks(home) {
  // Keep the homepage open, as when a learner opens a lesson in a second
  // tab. A visit should update the picker, but never mark the lesson done.
  await open(home);
  const choices = await home.$$eval("#lecture-picker option", options =>
    options.map(o => [decodeURIComponent(o.value), o.dataset.practice]));
  assert.ok(choices.length && new Set(choices.map(([path]) => path)).size === choices.length);
  const lesson = await localPage(home.browserContext());
  await lesson.setViewport({width:390, height:844, isMobile:true, hasTouch:true});
  let exercises = 0, labs = 0;
  for (const [i, [path, practice]] of choices.entries()) {
    assert.equal(decodeURIComponent(practice), path + "#practice");
    await open(lesson, practice);
    await home.waitForFunction(index => document.getElementById("lecture-picker").selectedIndex === index &&
      !document.getElementById("study-recent").hidden, {polling:50}, i);
    await studyState(home, path, true);
    const state = await lesson.evaluate(() => {
      const details = document.querySelectorAll("#practice details");
      for (const item of details) item.querySelector("summary").click();
      const lab = document.querySelector("[data-lab]");
      return {
        links: Array.from(document.querySelectorAll(".pager a"), a => decodeURIComponent(a.href)),
        exerciseCount: [...details].filter(item => item.open).length,
        hasLab: Boolean(lab), ready: !lab || (!lab.hidden && Boolean(lab.querySelector("output")))
      };
    });
    assert.ok(state.exerciseCount && state.ready, "Exercises or interactive example missing in " + path);
    for (const adjacent of [choices[i-1], choices[i+1]]) {
      if (adjacent) assert.ok(state.links.includes(portal + adjacent[0]), "Missing adjacent lecture in " + path);
    }
    await fits(lesson);
    exercises += state.exerciseCount;
    if (state.hasLab) labs++;
  }
  console.log(choices.length + " practice destinations, " + exercises + " solutions and " + labs + " interactive examples");
}

async function lessonNavigation(page) {
  await page.setViewport({ width: 360, height: 800, isMobile: true, hasTouch: true });
  const lesson = "Python Programming/Uni-II/lecture-3.html";
  const bar = "portal-lesson >>> ";
  await open(page, lesson);
  await follow(page, bar + "#next", "Python Programming/Uni-II/lecture-4.html");
  await follow(page, bar + "#prev", lesson);
  await follow(page, bar + "#course", "Python Programming/index.html");
  await open(page, lesson);
  await page.tap(bar + "button");
  await page.waitForSelector(bar + "#options a", { visible: true });
  await page.keyboard.press("Escape");
  assert.equal(await attr(page, bar + "button", "aria-expanded"), "false");
  assert.ok(await page.$eval("portal-lesson", el => el.shadowRoot.activeElement?.matches("button")));
  await page.tap(bar + "button");
  await follow(page, bar + '#options a[href$="#courses"]', "index.html#courses");
  assert.ok(await page.$("#courses[open] .library__course"));
}

const syllabus = "Discrete Mathematics/Discrete Math.pdf";
const patent = "Research Methodology/Unit V/CSEG3060_Unit5_L2_The_Patenting_Process";
async function checkSearch(page) {
  await open(page);
  await page.keyboard.press("/");
  assert.ok(await focused(page, "#portal-search-hero"), "Slash did not focus the home search");
  for (const [query, file] of [["CSEG2006 truth tables", truth], ["quiz", "quiz/index.html"],
    ["DSA", "Data Structures and Algorithms/index.html"],
    ["CSEG2079 lecture 7", "Data Structures and Algorithms/Unit I/L07_array-addresses.html"],
    ["CSEG1043 lecture 59", "Data Structures and Algorithms/Unit VI/L59_binary-search.html"],
    ["DSA Unit IV lecture 39", "Data Structures and Algorithms/Unit IV/L39_red-black.html"],
    ["MSc Data Science", "Data Structures and Algorithms/index.html"],
    ["B.Tech CSE", "Data Structures and Algorithms/index.html"],
    ["BTech AI/ML", "Discrete Mathematics/index.html"],
    ["assignment", "assignment/index.html"], ["class test", "exam/index.html"],
    ["study companion", "learning.html?view=companion"], ["offline library", "learning.html#offline"],
    ["research mentorship", "research.html#mentorship"],
    ["lecture 34", "Discrete Mathematics/Unit VI/L34_shortest-paths.html"],
    ["Konigsberg", "Discrete Mathematics/Unit VI/L32_euler-trails.html"],
    ["patenting process", patent + ".html"], ["CSEG2006 syllabus", syllabus]]) {
    const hits = await search(page, query);
    assert.ok(hits.includes(file), query + " did not find " + file + ": " + JSON.stringify(hits.slice(0, 5)));
    if (file.endsWith("/index.html")) assert.equal(hits[0], file, query + " should prioritize its entry page");
  }
  for (const query of ["CSEG2006 Unit II", "CSEG2006 Unit 2"]) {
    const hits = await search(page, query);
    assert.equal(new Set(hits).size, 6, query + " should return six lectures");
    assert.ok(hits.every(url => url.startsWith("Discrete Mathematics/Unit II/")), query + " leaked other units");
  }
}
async function filters(page) {
  await open(page);
  const selector = ".hero__search select.search__type";
  const cases = [
    ["Lecture", "patenting process", patent + ".html"],
    ["Notes", "patenting process", patent + "_Notes.html"],
    ["Lab", "university database", "Database Systems/lab-1.html"],
    ["Download", "CSEG2006", syllabus],
    ["Assessment", "assignment", "assignment/index.html"],
    ["Course", "CSEG2006", "Discrete Mathematics/index.html"],
    ["Post", "lost art", "blog/the-lost-art-of-learning.html"]
  ];
  for (const [type, query, expected] of cases) {
    await search(page, query);
    await page.waitForSelector(selector, { visible: true });
    assert.deepEqual(await page.select(selector, type), [type]);
    const hits = await readHits(page, "#portal-results-hero");
    assert.deepEqual(hits, [expected], type + " filter returned " + JSON.stringify(hits));
  }
  assert.deepEqual(await page.select(selector, ""), [""]);
  assert.equal((await search(page, "patenting process")).length, 2);
}
async function searchRecovery(page) {
  await page.evaluateOnNewDocument(() => {
    const fetch = window.fetch;
    let failOnce = true;
    window.fetch = function (url, ...opts) {
      if (failOnce && String(url).endsWith("assets/search-index.json")) {
        failOnce = false;
        return new Promise(resolve => { window.rejectIndex = () => resolve(new Response("", {status:503})); });
      }
      return fetch.call(window, url, ...opts);
    };
  });
  await open(page);
  await page.focus("#portal-search-hero");
  await page.keyboard.sendCharacter("truth");
  await page.evaluate(()=>window.rejectIndex());
  await page.waitForFunction(()=>document.querySelector("#portal-results-hero").innerText.includes("could not load"));
  const hits = await search(page, "CSEG 2006 truth tables");
  assert.equal(hits[0], truth);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  assert.equal(await attr(page,"#portal-search-hero","aria-activedescendant"),null);
  assert.equal(await attr(page,"#portal-search-hero","aria-expanded"),"false");
  await page.keyboard.press("ArrowDown");
  assert.ok(await attr(page,"#portal-search-hero","aria-activedescendant"));
  await page.click(".hero__search .search__clear");
  assert.equal(await page.$eval("#portal-search-hero", e=>e.value),"");
  assert.equal(await attr(page,"#portal-search-hero","aria-expanded"),"false");
  assert.equal((await search(page, "CSEG2006")).length,47);
}

async function deepLink(page) {
  await open(page, "Discrete Mathematics/Unit I/L01_motivation.html");
  await page.keyboard.press("/");
  const hits = await search(page, "CSEG2006 truth tables", "#portal-search-nav");
  assert.equal(hits[0], truth);
  await page.keyboard.press("ArrowDown");
  const active = await attr(page, "#portal-search-nav", "aria-activedescendant");
  assert.ok(active && (await page.$("#" + active)), "No active keyboard result");
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.equal(decodeURIComponent(page.url()), portal + truth);
  await fits(page);
}

async function slideControls(page) {
  await page.setViewport({width:320, height:740, isMobile:true, hasTouch:true});
  await open(page, patent + ".html#s2");
  const counter = () => page.$eval("#count", node => Number(node.textContent.split("/")[0]));
  assert.equal(await counter(), 2);
  assert.ok(await page.$eval("#stage-wrap", stage => {
    stage.scrollTop = 250;
    return stage.scrollTop > 0 && stage.scrollWidth <= stage.clientWidth;
  }));
  await page.tap('.bar button[onclick="go(1)"]');
  await page.waitForFunction(() => location.hash === "#s3" && !document.querySelector("#stage-wrap").scrollTop);
  assert.equal(await counter(), 3);
  await page.tap('.bar button[onclick="toggleNotes()"]');
  await page.waitForSelector("#notes.open", {visible:true});
  await page.keyboard.press("n");
  await page.waitForSelector("#notes", {hidden:true});
  await page.tap('.bar button[onclick="toggleOverview()"]');
  await page.tap("#ov-list button");
  assert.equal(await counter(), 1);
  await page.setViewport({width:1366, height:768});
  assert.ok(await page.evaluate(() => {
    const slide = document.getElementById("stage").getBoundingClientRect();
    return slide.width > 1000 && slide.top >= 48 && slide.bottom <= innerHeight - 40;
  }), "Projected slide overlaps the controls");
  await page.emulateMediaType("print");
  assert.equal(await page.$eval("portal-lesson", bar => getComputedStyle(bar).display), "none");
  assert.ok(await page.$$eval("#stage .slide", slides => slides.every(s => s.offsetHeight > 0)));
}

async function automation(page) {
  await page.setViewport({width:320, height:740, isMobile:true, hasTouch:true});
  await open(page, "DevOps Automation/Unit I/DA_Unit1_L01_Software_Delivery_Pipeline.html");
  await page.tap('.navbar button[onclick="go(1)"]');
  await page.waitForFunction(() => location.hash === "#s2");
  assert.equal(await page.$eval(".slide.active .fit", e => getComputedStyle(e).transform), "none");
  const start = await page.$eval("#lect-t", e => e.textContent);
  await page.tap('.navbar [data-timer="start"]');
  await page.waitForFunction(t => document.getElementById("lect-t").textContent !== t, {}, start);
  await page.tap('.navbar [data-timer="reset"]');
  assert.equal(await page.$eval("#lect-t", e => e.textContent), start);
  await page.tap('.topbar button[onclick="toggleOverview()"]');
  await page.waitForSelector("#overview", {visible:true});
  await page.keyboard.press("Escape");
  await page.waitForSelector("#overview", {hidden:true});
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => location.hash === "#s1");
}

async function readerTheme(page) {
  await open(page);
  await page.evaluate(() => localStorage.setItem("portal-theme", "dark"));
  const notes = "Modeling and Simulation/Unit II/MS_Unit2_Notes.html";
  await open(page, notes);
  await page.waitForSelector('html[data-theme="dark"] portal-lesson[dark]');
  await page.click('button[data-action="theme"]');
  await page.waitForSelector('html[data-theme="light"] portal-lesson:not([dark])');
  await page.reload();
  await page.waitForSelector('html[data-theme="light"] portal-lesson:not([dark])');
  await open(page);
  assert.equal(await attr(page, "html", "data-theme"), "dark");
}

async function operators(page) {
  await page.setViewport({width:320, height:740, isMobile:true, hasTouch:true});
  await open(page, "C Programming/lecture-7.html");
  const text = selector => page.$eval(selector, node => node.textContent);
  const run = action => page.tap('button[onclick="' + action + '()"]');
  await fits(page);
  await run("calculateResult");
  assert.equal(await text("#result"), "10 + 5 = 15");
  await page.select("#operator", "/");
  await page.$eval("#operand2", el => { el.value = "0"; });
  await run("calculateResult");
  assert.match(await text("#result"), /zero/);
  for (const [op, value] of [["&",1],["|",7],["^",6],["<<",40],[">>",0]]) {
    await page.select("#bitOp", op);
    await run("calculateBitwise");
    assert.equal(await text("#bitwiseResult"), "5 " + op + " 3 = " + value);
  }
  await page.select("#dataType", "double");
  await run("showSizeof");
  assert.match(await text("#sizeofResult"), /8 bytes/);
  await run("calculateGrade");
  assert.equal(await text("#gradeResult"), "Grade = B");
  await page.tap(".nav-btn:last-child");
  await page.waitForFunction(() => Math.abs(document.getElementById("practice").getBoundingClientRect().top) <= 1);
  await page.tap(".solution-btn");
  await page.waitForSelector(".solution", {visible:true});
  await fits(page);
}

async function projectorNavigation(page) {
  await page.setViewport({width:1366, height:768});
  for (const file of ["C Programming/lecture-15.html", "Database Systems/lecture-24.html"]) {
    await open(page, file);
    await fits(page);
    for (const [key, expected] of [["ArrowRight",1],["ArrowLeft",0]]) {
      await page.keyboard.press(key);
      await page.waitForFunction(i => {
        const slide = document.querySelectorAll(".slide")[i];
        const rect = slide.getBoundingClientRect();
        return slide.classList.contains("active") && getComputedStyle(slide).visibility === "visible" &&
          Math.abs(rect.left + rect.width / 2 - innerWidth / 2) < 1;
      }, {}, expected);
      await fits(page);
    }
  }
}

try {
  for (const app of ["quiz", "exam", "assignment"]) await verify(app + " self-test", page => selftest(page, app));
  for (const [w, h] of [[1440, 900], [390, 844], [360, 800]]) {
    await verify(w + "px navigation, theme, keyboard and layout", page => layout(page, w, h));
  }
  for (const mobile of [false, true]) {
    await verify((mobile ? "touch" : "desktop") + " study, practice, resume, library and assessments",
      page => studyHome(page, mobile));
  }
  await verify("malformed or unavailable browser storage", storageFallback);
  await verify("all current lecture links, practice solutions and cross-tab resume", allPracticeLinks);
  await verify("nested lesson links and shadow menu", lessonNavigation);
  await verify("course and assessment searches", checkSearch);
  await verify("resource type filters", filters);
  await verify("keyboard navigation from a nested lecture", deepLink);
  await verify("slide links, scrolling, notes, overview, projection and print", slideControls);
  await verify("touch slide navigation, timer, reset and keyboard shortcuts", automation);
  await verify("reader theme inheritance and course-specific preferences", readerTheme);
  await verify("C operator examples, in-page navigation and practice solutions", operators);
  await verify("C and database projector navigation in both directions", projectorNavigation);
  await verify("retry after failed fetch, clearing and full course results", searchRecovery);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
