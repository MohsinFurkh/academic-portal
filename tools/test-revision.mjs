// Run with node tools/test-revision.mjs, using the same local Chrome and
// Puppeteer settings as tools/test-portal.mjs. No requests leave the browser.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = new URL("../", import.meta.url);
const base = "https://portal.invalid/academic-portal/";
const read = path => readFileSync(new URL(path, root), "utf8");
const sheets = Object.assign({}, ...readdirSync(new URL("tools/study/", root))
  .filter(name => name.endsWith(".json")).map(name => JSON.parse(read("tools/study/" + name))));
const types = {".css":"text/css", ".js":"application/javascript", ".html":"text/html; charset=utf-8"};
const errors = [];
const browser = await puppeteer.launch({headless:true, pipe:true, executablePath:process.env.CHROME_BIN,
  args:["--disable-background-networking", "--disable-sync", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND"]});

async function offlineTab(width) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({width, height:840, hasTouch:width < 800, isMobile:width < 800});
  await page.setRequestInterception(true);
  page.on("request", request => {
    const url = request.url();
    // A revision sheet is static. Catch even an attempted submission or API
    // request regardless of whether the target would accept it.
    if (request.method() !== "GET" || ["xhr","fetch","ping","websocket"].includes(request.resourceType())) {
      errors.push("Unexpected request: " + request.method() + " " + url);
      return request.abort();
    }
    if (!url.startsWith(base)) return request.abort();
    const name = url.slice(base.length).split(/[?#]/)[0];
    if (name === "images/icon.jpg") return request.respond({status:204});
    if (name !== "learning.html" && !/^assets\/[\w-]+\.(js|css)$/.test(name)) {
      errors.push("Unexpected local request: " + name);
      return request.abort();
    }
    return request.respond({contentType:types[extname(name)], body:read(name)});
  });
  page.on("pageerror", error => errors.push(page.url() + " " + error.message));
  await page.evaluateOnNewDocument(() => {
    // Detect transient writes too, even if an answer is later cleared.
    window.storageChanges = [];
    for (const method of ["setItem", "removeItem", "clear"]) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        window.storageChanges.push([method, args[0]]);
        return original.apply(this, args);
      };
    }
    window.printCalls = 0;
    window.print = () => { window.printCalls++; };
  });
  return page;
}

// Runs in the actual learning page. Exercise the native controls and compare
// feedback with the authoring files, independent of the generated answer key.
function checkRevision({course, number, count, paths, sheet}) {
  const one = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  // Chrome can report layout boxes inside a closed <details> even while
  // its content is skipped. checkVisibility accounts for that ancestor.
  const visible = el => el && el.checkVisibility({visibilityProperty:true});
  const check = (condition, msg) => { if (!condition) throw new Error(msg); };
  const same = (actual, expected, msg) => check(JSON.stringify(actual) === JSON.stringify(expected), msg);
  const fits = () => check(document.documentElement.scrollWidth <= innerWidth + 1, "Document overflow");
  same(one(".learn-content h2").textContent, sheet.title, "Wrong revision title");
  same(one(".learn-outcome").textContent, sheet.outcome, "Wrong learning outcome");
  same(all(".learn-essentials li").map(el => el.textContent), sheet.essentials, "Wrong key ideas");
  same(one(".learn-mistake .learn-question").textContent, sheet.mistake, "Wrong pitfall");
  const roadmap = location.pathname + "?course=" + course + "&unit=";
  const revision = n => roadmap + n + "&view=revision";
  const target = a => decodeURIComponent(a.pathname + a.search + a.hash);
  same(target(one('.learn-tabs [aria-current="page"]')), revision(number), "Wrong active tab");
  same(target(one('.learn-step[aria-current="step"]')), revision(number), "Wrong active step");
  same(all(".learn-pager a").map(target), [number-1, number+1]
    .filter(n => n >= 1 && n <= count).map(revision), "Previous/next leave the unit sequence");
  same(all(".learn-revisit a").map(target), [roadmap + number, ...paths.map(path =>
    new URL(".", location.href).pathname + path + "#practice")], "Wrong resource links");
  same(target(one(".learn-quiz-link")), revision(number) + "#diagnostic", "Broken self-check link");
  fits();

  const pairs = [sheet.worked, ...sheet.practice];
  same(all(".learn-exercise .learn-question").map(p => p.textContent), pairs.map(p => p[0]), "Wrong exercises");
  same(all("#practice .learn-eyebrow").map(p => p.textContent), ["Warm-up","Apply","Challenge"], "Practice order");
  const details = all(".learn-exercise details");
  const solutions = all(".learn-solution");
  same(solutions.map(el => el.textContent), pairs.map(p => p[1]), "Wrong solutions");
  check(details.length === pairs.length && !solutions.some(visible), "Solutions revealed before opening");
  for (const [i, detail] of details.entries()) {
    const summary = detail.querySelector("summary");
    summary.click();
    check(solutions.every((p,j) => visible(p) === (i === j)), "Solution disclosure leaked across questions");
    fits();
    summary.click();
  }

  const form = one("#diagnostic form");
  const fields = [...form.querySelectorAll("fieldset")];
  const submit = form.querySelector('[type="submit"]');
  const retry = form.querySelector('[type="button"]');
  const result = form.querySelector('[role="status"]');
  const feedback = all(".learn-explanation");
  const keys = all(".learn-print-answer");
  const options = fields.map(field => [...field.querySelectorAll('input[type="radio"]')]);
  const blank = () => check(visible(submit) && !visible(retry) && !result.textContent &&
    !feedback.some(visible) && !keys.some(visible) &&
    options.flat().every(input => !input.checked && !input.disabled && input.required), "Dirty form or answer leakage");
  same(fields.map(f => f.querySelector("legend").textContent), sheet.quiz.map(([q],i) => (i+1) + ". " + q),
    "Wrong diagnostic prompts");
  same(fields.map(f => [...f.querySelectorAll("label")].map(l => l.textContent)),
    sheet.quiz.map(q => q[1]), "Wrong diagnostic choices");
  const explanations = sheet.quiz.map(([,choices,correct,why]) => choices[correct] + ". " + why);
  same(keys.map(k => k.textContent), explanations.map(e => "Answer — " + e), "Wrong print key");
  blank();
  options[0][0].click();
  check(!form.checkValidity(), "Incomplete response accepted");
  submit.click();
  check(!result.textContent && !feedback.some(visible), "Incomplete submission was scored");
  for (const score of [0, 2, 3]) {
    for (const [i, inputs] of options.entries()) {
      const correct = sheet.quiz[i][2];
      inputs[i < score ? correct : (correct + 1) % inputs.length].closest("label").click();
    }
    check(form.checkValidity(), "Completed form invalid");
    submit.click();
    check(result.textContent.startsWith(score + " of 3 correct.") && result === document.activeElement,
      "Unexpected score or announcement for " + score + " correct");
    check(!visible(submit) && visible(retry) && options.flat().every(el => el.disabled), "Update allowed after scoring");
    for (const [i, answer] of feedback.entries()) {
      const right = i < score;
      check(visible(answer) && answer.dataset.right === String(right) &&
        answer.textContent === (right ? "Correct. " : "Review this answer. ") + explanations[i],
        "Wrong feedback for question " + (i+1));
    }
    check(!keys.some(visible) && !solutions.some(visible), "Quiz leaked other answers");
    fits();
    retry.click();
    blank();
    check(document.activeElement === options[0][0], "Retry lost keyboard focus");
  }
  check(!window.storageChanges.length && !localStorage.length && !sessionStorage.length, "Revision wrote browser data");
}

async function printSheet(page) {
  // Simulate the browser's print lifecycle without opening an OS print dialog.
  await page.evaluate(() => {
    document.querySelector("#practice summary").click();
    document.querySelector(".learn-print").click();
    window.dispatchEvent(new Event("beforeprint"));
  });
  await page.emulateMediaType("print");
  const state = await page.evaluate(() => {
    const count = selector => [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length).length;
    return [window.printCalls, count(".learn-print-course"), count(".learn-solution"), count(".learn-print-answer"),
      count(".learn-print, .learn-quiz button, .learn-tabs, .learn-pager, .learn-side")];
  });
  await page.emulateMediaType("screen");
  const restored = await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
    return [...document.querySelectorAll(".learn-exercise details")].map(d => d.open);
  });
  assert.deepEqual(state, [1,1,4,3,0], "Print button, course, solutions, key or hidden controls");
  assert.deepEqual(restored, [false,true,false,false], "Print changed which solutions were open");
}

try {
  const pages = await Promise.all([offlineTab(320), offlineTab(1280)]);
  await pages[0].goto(base + "learning.html?view=revision");
  const catalogue = await pages[0].evaluate(() => window.portalCourses.map(c => ({
    course:c.id, folder:c.guide.split("/")[0], units:c.units.map(u =>
      ({label:u.label, paths:["math","dsa"].includes(c.id) ? u.items.map(i => i.path) : []}))
  })));
  assert.deepEqual(catalogue.map(c => c.folder).sort(), Object.keys(sheets).sort());
  const jobs = [];
  for (const {course, folder, units} of catalogue) {
    assert.deepEqual(units.map(u => u.label).sort(), Object.keys(sheets[folder]).sort());
    units.forEach(({label, paths}, i) => jobs.push({course, number:i+1, count:units.length, paths, sheet:sheets[folder][label]}));
  }
  let passed = 0, prints = 0;
  await Promise.all(pages.map(async (page, index) => {
    for (let i = index; i < jobs.length; i += pages.length) {
      const job = jobs[i];
      const address = base + "learning.html?course=" + job.course + "&unit=" + job.number + "&view=revision";
      try {
        await page.goto(address, {waitUntil:"load"});
        await page.evaluate(checkRevision, job);
        if (job.number === 1) {
          await printSheet(page);
          prints++;
        }
        passed++;
      } catch (error) {
        errors.push(job.course + " unit " + job.number + " — " + error.message.split("\n")[0]);
      }
    }
  }));
  console.log(passed + "/" + jobs.length + " revision sheets, " + passed*3 + " practice and " +
    passed*3 + " diagnostic items, " + prints + " print and restore checks");
  if (errors.length) {
    console.error(errors.slice(0, 8).join("\n"));
    throw new Error(errors.length + " revision errors");
  }
} finally {
  await browser.close();
}
