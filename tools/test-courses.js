/* Run with node tools/test-courses.js. No browser or network required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const phaseA = "Machine Learning Foundations/ML-Foundations-PhaseA";
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const index = read(phaseA + "/index.html");
const slugs = Array.from(index.matchAll(/<a\b[^>]*\bdata-slug="([^"]+)"/g), m => m[1]);

test("Phase A recommends the first unfinished lecture, including gaps and reset", () => {
  // Run the actual progress script with only the browser features it uses.
  const script = Array.from(index.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))
    .find(m => m[1].includes("function resetProgress("));
  assert.ok(script, "Phase A progress script is missing");
  assert.ok(slugs.length > 1, "Phase A lecture cards are missing");
  const nodes = { "s-done": {}, ptext: {}, pfill: { style: {} } };
  const done = new Set();
  const page = {
    document: { getElementById: id => nodes[id], querySelector: () => null },
    localStorage: {
      getItem: key => key === "mlc-done"
        ? JSON.stringify(Object.fromEntries([...done].map(slug => [slug, 1]))) : null,
      removeItem: key => { if (key === "mlc-done") done.clear(); }
    }
  };
  vm.runInNewContext(script[1], page, { filename: "Phase A progress" });
  assert.match(nodes.ptext.textContent, /Lecture 0?1\b/);
  for (const slug of slugs) {
    done.add(slug);
    page.refresh();
    assert.equal(nodes["s-done"].textContent, done.size);
    if (done.size < slugs.length) {
      const next = nodes.ptext.textContent.match(/Lecture (\d+)/);
      assert.equal(Number(next?.[1]), done.size + 1, nodes.ptext.textContent);
    }
  }
  assert.match(nodes.ptext.textContent, /Phase B/);
  done.delete(slugs[1]);
  page.refresh();
  assert.match(nodes.ptext.textContent, /Lecture 0?2\b/);
  page.resetProgress();
  assert.equal(done.size, 0);
  assert.equal(nodes["s-done"].textContent, 0);
});

function assertLink(from, to) {
  assert.ok(fs.existsSync(path.join(root, to)), "Missing resource: " + to);
  const hrefs = [...read(from).matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)];
  assert.ok(hrefs.some(([, url]) =>
    path.resolve(root, path.dirname(from), decodeURI(url.split(/[?#]/)[0])) === path.resolve(root, to)
  ), from + " must link to " + to);
}

test("Phase B is reachable from both the Phase A roadmap and its last lesson", () => {
  const phaseB = "Machine Learning Foundations/ML-Foundations-PhaseB/index.html";
  assertLink(phaseA + "/index.html", phaseB);
  assertLink(phaseA + "/" + slugs.at(-1) + ".html", phaseB);
});

test("Python Unit I leads into the first published lesson of Unit II and back", () => {
  const last = "Python Programming/Unit-I/lecture-4.html";
  const first = "Python Programming/Uni-II/lecture-1.html";
  assertLink(last, first);
  assertLink(first, last);
});

test("The first C and database labs provide working study resources", () => {
  assertLink("C Programming/lab-1.html", "C Programming/lecture-3.html");
  assertLink("C Programming/lab-1.html", "Devops Overview/Unit III/lecture14.html");
  assertLink("Database Systems/lab-1.html", "Database Systems/Exp-1/Exp-1 er_diagram_specifications.md");
});
