// Run after ./tools/build.sh --home with the Chrome settings in test-study-tools.mjs.
// Serve only the current checkout. No live accounts, remote assets or production writes.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {extname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = fileURLToPath(new URL("../", import.meta.url));
const files = new Set(execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  {cwd: root, encoding: "utf8"}).split("\0"));
const types = {".js":"application/javascript", ".css":"text/css", ".html":"text/html; charset=utf-8",
  ".json":"application/json", ".jpg":"image/jpeg", ".png":"image/png", ".svg":"image/svg+xml",
  ".webp":"image/webp", ".woff2":"font/woff2", ".ico":"image/x-icon", ".webmanifest":"application/manifest+json"};
const base = "https://portal.invalid/academic-portal/";
const guide = base + "Data Structures and Algorithms/index.html";
const browser = await puppeteer.launch({headless:true, pipe:true, executablePath:process.env.CHROME_BIN,
  args:["--disable-background-networking", "--disable-sync", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND"]});
const errors = [];

async function localTab() {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({width:320, height:800, isMobile:true, hasTouch:true});
  await page.setRequestInterception(true);
  page.on("request", request => {
    const url = request.url();
    if (!url.startsWith(base) || request.method() !== "GET") {
      if (request.resourceType() === "script") errors.push("External script " + url);
      return request.abort();
    }
    const path = decodeURIComponent(url.slice(base.length).split(/[?#]/)[0]);
    if (!files.has(path) || !types[extname(path)]) {
      errors.push("Missing local asset " + path);
      return request.respond({status:404});
    }
    return request.respond({contentType:types[extname(path)], body:readFileSync(resolve(root, path))});
  });
  page.on("pageerror", error => errors.push(page.url() + " " + error.message));
  return page;
}

async function directory(page) {
  await page.goto(guide);
  const data = await page.evaluate(() => {
    const hrefs = root => [...root.querySelectorAll("a.entry__title")].map(a => decodeURIComponent(a.href));
    const units = [...document.querySelectorAll(".group[id^=unit-]")].map(hrefs);
    const labs = hrefs(document.querySelector("#labs"));
    const paths = [...units.flat(), ...labs];
    const actions = [...document.querySelectorAll(".entry")].map(row =>
      [...row.querySelectorAll(".entry__acts a")].map(a => decodeURIComponent(a.href)));
    const find = document.querySelector("#find");
    function filter(s) {
      find.value = s;
      find.dispatchEvent(new Event("input", {bubbles:true}));
      return [...document.querySelectorAll(".entry:not([hidden]) a.entry__title")].map(a => decodeURIComponent(a.href));
    }
    const match = filter("dijkstra");
    const missing = filter("doesnotexist123");
    const empty = !document.querySelector("#empty").hidden;
    document.querySelector("#empty button").click();
    return {units, labs, paths, actions, match, missing, empty,
      reset:document.querySelectorAll(".entry:not([hidden])").length, width:document.documentElement.scrollWidth};
  });
  assert.deepEqual(data.units.map(u => u.length), [12,10,10,10,10,8]);
  assert.equal(data.labs.length, 10);
  assert.equal(new Set(data.paths).size, 70);
  assert.deepEqual(data.actions, data.paths.map(p => [p+"#activity",p+"#practice"]));
  assert.ok(data.match.includes(data.paths[51]));
  assert.equal(data.missing.length, 0);
  assert.ok(data.empty);
  assert.equal(data.reset, data.paths.length);
  assert.ok(data.width <= 321, "Course guide overflow");
  return [data.units.flat(), data.labs];
}

// Inspect each intermediate frame, including closing and reopening the answer panels.
// Run the synchronous checks in the page to keep the 70-page audit practical.
function inspect(isLab, number) {
  const one = sel => document.querySelector(sel);
  const all = sel => [...document.querySelectorAll(sel)];
  const check = (ok, msg) => { if (!ok) throw Error(location.pathname + " " + msg); };
  const fits = () => check(document.documentElement.scrollWidth <= innerWidth + 1, "horizontal overflow");
  const visible = el => Boolean(el?.getClientRects().length);
  fits();
  check(visible(one(".learn-tools button[data-field=done]")), "missing study tools");
  check(visible(one(".sandbox output")) && one(".sandbox output").textContent.trim(), "empty simulation output");
  check(visible(one(".sandbox .controls :is(button,input,select)")), "missing simulation controls");
  check(one(".sandbox .plot").childElementCount, "missing visualization");
  const simNext = one(".sandbox [data-action=next]");
  if (simNext && !simNext.disabled) {
    simNext.click();
    const range = one('.sandbox input[type="range"]');
    check(range.valueAsNumber === 1, "simulation step");
    range.value = range.max;
    range.dispatchEvent(new Event("input", {bubbles:true}));
    check(simNext.disabled && one(".sandbox output").textContent.trim(), "simulation final state");
    fits();
    one(".sandbox [data-action=reset]").click();
    check(range.valueAsNumber === 0, "simulation reset");
  }
  // Check model results with changed inputs as well as the prebuilt examples.
  const output = () => one(".sandbox output").textContent;
  const press = label => all(".sandbox button").find(b => b.textContent === label).click();
  function change(field, value) {
    field.value = value;
    field.dispatchEvent(new Event("change", {bubbles:true}));
  }
  function finish() {
    const slider = one('.sandbox input[type="range"]');
    slider.value = slider.max;
    slider.dispatchEvent(new Event("input", {bubbles:true}));
  }
  if (!isLab) {
    const numbers = all(".sandbox input[type=number]");
    const list = one(".sandbox input:not([type])");
    if (number === 7) {
      change(numbers[0], 2);
      change(numbers[1], 3);
      check(output().includes("1044"), "row-major address");
      change(numbers[0], 3);
      check(output().includes("Enter"), "out-of-range matrix row accepted");
    } else if (number === 17) {
      for (let i = 0; i < 3; ++i) press("Follow next");
      check(one(".sandbox .hot small").textContent === "N1", "circular link failed to wrap");
      press("Insert after");
      check(all(".sandbox .cell").length === 4, "list insertion");
      press("Unlink next");
      check(all(".sandbox .cell").length === 3, "list removal");
    } else if (number === 19) {
      change(list,"(a,(b,c),())"); finish();
      check(output().includes("Top-level length 3") && output().includes("Atoms visited 3"), "generalized list");
      change(list,"(a,,b)");
      check(output().includes("Enter"), "invalid list accepted");
    } else if (number === 20) {
      change(numbers[0],17);finish();
      check(output().includes("Found 17 at base index 4"),"skip-list hit");
      change(numbers[0],16);finish();
      check(output().includes("absent"),"skip-list miss");
    } else if (number === 21) {
      change(list,"x^2 + 1");change(all(".sandbox input:not([type])")[1],"-x^2 - 1");finish();
      check(output().includes("0"),"polynomial cancellation");
    } else if (number === 23) {
      for (let i = 0; i < 4; ++i) press("Pop");
      check(/underflow/i.test(output()), "empty stack");
      for (let i = 0; i < 7; ++i) press("Push");
      check(/full/i.test(output()) && all(".sandbox .cell").length === 6, "full stack");
    } else if (number === 25) {
      change(list,"A^B^C");finish();
      check(output().includes("A B C ^ ^"), "right-associative exponent");
      change(list,"(A+B)*C");finish();
      check(output().includes("A B + C *"), "grouped expression");
    } else if (number === 31) {
      change(list,"3 1");finish();
      check(output().includes("Mean waiting time = 1.50"), "round-robin waiting");
    } else if (number === 36 || number === 38) {
      change(list,"4 2 6 1 3 5 7");change(numbers[0],4);finish();
      check(all(".sandbox .cell").map(c=>c.textContent).join() === "1,2,3,5,6,7","delete two-child root");
    } else if (number === 39) {
      const colors = all(".sandbox select");
      check(output().startsWith("Invalid"),"missed red-red path");
      change(colors[1],"Black"); change(colors[2],"Black");
      check(output().startsWith("Valid"),"unexpected colour violation");
    } else if (number === 41) {
      finish();
      check(one(".sandbox svg text").textContent === "10 | 20", "B-tree merge and deletion");
    } else if (number === 37) {
      change(list, "30 20 10");
      simNext.click();
      simNext.click();
      check(/right at 30/i.test(output()), "AVL single rotation");
      finish();
      check(all(".sandbox .cell").map(c => c.textContent).join() === "10,20,30", "AVL inorder");
    } else if (number === 45) {
      change(numbers[0], 10);
      press("Delete");
      change(numbers[0], 17);
      press("Find");
      check(output().includes("17 is at 4"), "lookup must probe past a tombstone");
      press("Insert");
      check(output().includes("1/7"), "duplicate key after tombstone");
      change(numbers[0], 24);
      press("Insert");
      check(output().includes("24 at 3"), "first tombstone should be reused");
    } else if (number === 50 || number === 51) {
      finish();
      check(output().includes("cost = 14."), "minimum spanning tree cost");
      change(numbers[0], 9);
      finish();
      check(output().includes("cost = 16."), "new spanning tree after changing an edge");
    } else if (number === 52) {
      finish();
      check(/F at distance 12\./.test(output()), "shortest path to F");
    } else if (number >= 54 && number <= 58) {
      change(list, "3 1 3 2");
      finish();
      check(all(".sandbox .column span").map(c => c.textContent).join() === "1,2,3,3", "sort result");
      if ([54, 56, 57].includes(number)) {
        check(all(".sandbox .column small").map(c => c.textContent).join() === "B,D,A,C", "stable order");
      }
    } else if (number === 59) {
      change(list, "3 1 2");
      check(output().includes("nondecreasing"), "unsorted binary-search input accepted");
      change(list, "1 2 2 5");
      finish();
      check(output().includes("First match at index 1"), "first duplicate in binary search");
      change(numbers[0], 7);
      finish();
      check(output().includes("Insertion index 4"), "binary-search miss");
    }
    fits();
  }
  let count = 0;
  if (isLab) {
    check(all("#method tbody tr").length >= 3, "missing test cases");
    const ref = one("#reference details");
    const code = one("#reference details pre code");
    check(!ref.open && code.textContent.trim(), "missing reference implementation");
    ref.querySelector("summary").click();
    check(visible(code), "reference did not open");
    const download = ref.querySelector("a[download]");
    check(download.download === location.pathname.split("/").pop().toLowerCase().replace(".html",".c"), "wrong C filename");
    check(decodeURIComponent(download.href.split(",")[1]).trim() === code.textContent.trim(), "download differs from displayed C");
    fits();
    ref.querySelector("summary").click();
    check(!ref.open, "reference did not close");
  } else {
    check(all("#example ol > li").length >= 3, "incomplete worked example");
    check(one("#method pre code").textContent.trim(), "empty implementation");
    const frames = all(".trace ol > li");
    const button = name => one(".trace [data-action=" + name + "]");
    function at(i) {
      check(frames.filter(visible).length === 1 && visible(frames[i]), "wrong visible step " + i);
      check(frames[i].querySelector(".cell") && frames[i].querySelector("p").textContent.trim(), "empty step");
      check(button("prev").disabled === (i === 0), "back boundary");
      check(button("next").disabled === (i === frames.length-1), "forward boundary");
      fits();
    }
    count = frames.length;
    check(count >= 4, "incomplete trace");
    at(0);
    button("play").click();
    check(button("play").textContent === "Pause", "play did not start");
    button("play").click();
    check(button("play").textContent === "Play", "play did not pause");
    for (let i = 1; i < count; ++i) { button("next").click(); at(i); }
    button("prev").click();
    at(count-2);
    button("reset").click();
    at(0);
  }
  const answers = all("#practice .exercise details");
  check(answers.length === 3, "expected three questions");
  for (const answer of answers) {
    check(!answer.open && answer.parentElement.querySelector("p").textContent.trim(), "question missing or open");
    answer.querySelector("summary").click();
    check(answer.open && visible(answer.querySelector("p")) && answer.querySelector("p").textContent.trim(),
      "missing worked solution");
    fits();
    answer.querySelector("summary").click();
    check(!answer.open, "answer did not close");
  }
  return {count, links:all(".pager a").map(a => decodeURIComponent(a.href)),
    recent:localStorage.getItem("portal-last-dsa")};
}

async function home(page, paths) {
  await page.setViewport({width:1280,height:840});
  const picker = "#dsa-lecture-picker";
  const link = sel => page.$eval(sel, a => decodeURIComponent(a.href));
  const follow = async sel => {
    await Promise.all([page.waitForNavigation(), page.click(sel)]);
  };
  await page.goto(base + "index.html");
  const values = await page.$$eval(picker + " option", options => options.map(o => o.value));
  assert.deepEqual(values.map(v => base + decodeURIComponent(v)), paths);
  for (const [count, i] of [0, 60].entries()) {
    await page.select(picker, values[i]);
    assert.equal(await link("#dsa-study-open"), paths[i]);
    assert.equal(await link("#dsa-study-practice"), paths[i] + "#practice");
    await follow("#dsa-study-open");
    assert.equal(decodeURIComponent(page.url()), paths[i]);
    await page.click(".learn-tools button[data-field=done]");
    await page.goto(base + "index.html");
    assert.equal(await page.$eval(picker, el => el.value), values[i]);
    assert.equal(await page.$eval("#dsa-study-open", el => el.innerText.trim()),
      count ? "Resume lab" : "Resume lecture");
    assert.equal(await page.$eval("#dsa-my-learning .learn-home-count", el => el.innerText), (count+1)+"/70");
    await follow("#dsa-study-practice");
    assert.equal(decodeURIComponent(page.url()), paths[i] + "#practice");
    await follow(".pager a:last-child");
    assert.equal(decodeURIComponent(page.url()), paths[i+1]);
    await page.goto(base + "index.html");
  }
}

try {
  const page = await localTab();
  const [lectures, labs] = await directory(page);
  console.log("PASS six DSA units, guide filtering and 140 activity and practice links");
  let frames = 0;
  for (const pages of [lectures, labs]) {
    const lab = pages === labs;
    const back = guide + (lab ? "#labs" : "");
    for (const [i, url] of pages.entries()) {
      await page.goto(url);
      const result = await page.evaluate(inspect, lab, i+1);
      assert.deepEqual(result.links, [pages[i-1] || back, pages[i+1] || back], url);
      assert.equal(result.recent, url.slice(base.length), url);
      frames += result.count;
    }
  }
  console.log("PASS 60 lectures,", frames, "trace steps, 10 labs, 70 visualizations, 210 solutions and 320px layout");
  await home(page, [...lectures, ...labs]);
  assert.deepEqual(errors, []);
  console.log("PASS lecture and lab navigation, practice, progress and resume");
} finally {
  await browser.close();
}
