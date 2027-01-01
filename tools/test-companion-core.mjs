// No DOM, storage, network, dependencies or model downloads. Run from any directory.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const evaluate = (file, box) => vm.runInNewContext(read(file), box, { filename: file });
const index = { window: {} };
evaluate('assets/learning-index.js', index);
const excluded = 'Database Systems/database_lab_viva.html';
const manifest = new Set();
const coursePaths = new Set();
const assets = 'assets/companion/';
const core = 'assets/companion-core.js';
const fresh = () => {
  const box = { window: {} };
  evaluate(core, box);
  return box;
};

let passages = 0;
let syllabusOnly = 0;
let bytes = 0;
for (const course of index.window.portalCourses) {
  for (const [unit, {items}] of course.units.entries()) {
    const name = course.id + '-' + (unit + 1) + '.js';
    manifest.add(name);
    const module = assets + name;
    const expected = Array.from(items, item => item.path).filter(path => path !== excluded);
    const box = fresh();
    const { ask, sections } = box.window.portalCompanion;
    let registered;
    // Inspect exactly what a module publishes, then load it through the real API.
    evaluate(module, {window: {portalCompanion: {register(packet) { registered = Object.keys(packet); }}}});
    assert.deepEqual(registered, expected, module);
    bytes += Buffer.byteLength(read(module));
    evaluate(module, box);
    // A duplicate packet cannot replace already loaded source objects.
    const before = expected.map(path => sections(path));
    evaluate(module, box);
    expected.forEach((path, i) => assert.equal(sections(path), before[i]));
    if (!items.length) syllabusOnly++;
    for (const path of expected) {
      assert(!coursePaths.has(path), path);
      coursePaths.add(path);
      const source = read(path);
      const plain = source.toLowerCase();
      const words = new Set(plain.replace(/<\/?(?:b|strong|em|i|span|code)\b[^>]*>/g, '').match(/[a-z]+/g));
      const ids = new Set(Array.from(source.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi), match => match[1]));
      const refs = sections(path);
      assert(refs.length >= 1 && refs.length <= 48, path);
      assert(Object.isFrozen(refs));
      assert.equal(new Set(refs.map(ref => ref.text)).size, refs.length, path);
      passages += refs.length;
      for (const section of refs) {
        const {heading, text, href} = section;
        assert(Object.isFrozen(section));
        assert(heading.length > 0 && text.length >= 24 && [...text].length <= 510, path);
        assert.doesNotMatch(heading + ' ' + text, /(?:[\w.-]+@[\w.-]+\.\w+|https?:\/\/|<script|\b(?:SAP[ _-]?ID|student ID|answer key|show solution|correct answer|submit quiz|mohsin|furkh)\b)/i, path);
        assert.doesNotMatch(heading, /\b(?:homework|assessment criteria|exercise[s]?|self[ -]check|quiz|submission requirements)\b/i, path);
        assert(href === path || href.startsWith(path + '#'), href);
        const fragment = decodeURIComponent(href.slice(path.length));
        if (!fragment) {
          // Older scripted decks have no fragment routing. The label must
          // identify the actual slide even when the link opens the deck.
          assert.match(heading, /^Slide \d+ · /, path);
        } else if (fragment.startsWith('#:~:text=')) {
          const quoted = fragment.slice('#:~:text='.length);
          assert(quoted.length >= 4 && (heading.includes(quoted) || text.includes(quoted) ||
            refs.some(ref => ref.text.includes(quoted))), href);
        } else if (!ids.has(fragment.slice(1))) {
          assert.match(fragment, /^#s\d+$/, href);
          assert(heading.startsWith('Slide ' + fragment.slice(2) + ' · '), heading);
          assert(source.includes('location.hash') || source.includes('deck.js'), href);
        }
        if (course.id === 'math') assert.match(fragment, /^#(?:ideas|origins|method|example)$/, path);
        // Cross-check the vocabulary against the original document, allowing
        // inline HTML emphasis, formula markup and punctuation normalization.
        for (const token of new Set(text.toLowerCase().match(/[a-z]{5,}/g))) {
          assert(words.has(token) || plain.includes(token), path + ' — ' + token);
        }
      }
      const sample = refs.find(ref => /[a-z]{4,}/i.test(ref.text));
      const results = ask(path, sample.text, 1);
      assert(results.length === 1 && refs.includes(results[0]), 'Cannot retrieve ' + path);
      assert.equal(ask(path, 'zyqvx unknowntermely unrelatedwordz').length, 0, path);
      assert.equal(ask(path, '').length, 0, path);
      assert.equal(ask(path, sample.text, 1)[0], results[0]);
    }
    assert.equal(sections(excluded).length, 0);
  }
}
assert.deepEqual(new Set(readdirSync(new URL(assets, root))), manifest);
assert.equal(coursePaths.size, 367);
assert.equal(syllabusOnly, 5);

const sandbox = fresh();
const {ask, sections} = sandbox.window.portalCompanion;
const math = 'Discrete Mathematics/Unit II/L03_truth-tables.html';
const intro = 'Discrete Mathematics/Unit I/L01_motivation.html';
assert.equal(ask(math, 'What is an implication?').length, 0);
evaluate(assets + 'math-2.js', sandbox);
assert.equal(sections(intro).length, 0);
assert.equal(ask(intro, 'exams').length, 0);
for (const packet of ['math-1', 'ml-1', 'python-2', 'automation-1']) evaluate(assets + packet + '.js', sandbox);
const prompts = [
  [math, 'When is an implication false?', /p holds and q fails/, '#ideas'],
  [math, 'When is p → q false?', /p holds and q fails/, '#ideas'],
  [math, 'What does biconditional mean?', /requires both directions/, '#method'],
  [math, 'What is a contrapositive?', /¬q → ¬p/, '#ideas'],
  [math, 'How many rows are in a truth table?', /2\^n rows/, '#method'],
  [math, 'What is the difference between converse and inverse?', /converse and inverse agree/, '#method'],
  [intro, 'What is discrete mathematics?', /distinguished and counted/, '#ideas'],
  ['Discrete Mathematics/Unit II/L02_propositions.html', 'Define proposition', /declarative sentence/, '#ideas'],
  ['Discrete Mathematics/Unit II/L04_equivalences.html', 'What is a tautology?', /true for every assignment/, '#ideas'],
  ['Machine Learning Foundations/ML-Foundations-PhaseA/01-what-a-function-is.html', 'What is a bijection?', /bijective/, '#s4'],
  ['Python Programming/Uni-II/lecture-4.html', 'How can I sort a list?', /sort a list in-place/i, '#:~:text=Sorting%20Lists'],
  ['DevOps Automation/Unit I/DA_Unit1_L01_Software_Delivery_Pipeline.html', 'What is continuous delivery?', /deployable to production/, '#s9'],
];
for (const [path, query, expected, fragment] of prompts) {
  const results = ask(path, query);
  assert(results.length > 0 && results.length <= 3, query);
  assert(results.every(item => sections(path).includes(item)));
  assert.match(results[0].text, expected, query);
  assert.equal(results[0].href, path + fragment, query);
  assert.equal(ask(path, query, 1)[0], results[0]);
}
for (const query of [null, {}, undefined, '?!', 'what is the', 'where is the Eiffel Tower?',
  'what is the capital of France?', 'tell me about conditional quantum astronomy',
  'z'.repeat(10000), '<script>alert(1)</script>']) assert.equal(ask(math, query).length, 0);
for (const limit of [0, -1, NaN, 0.5]) assert.equal(ask(math, 'conditional', limit).length, 0);
for (const path of ['__proto__', 'constructor', '../index.html', excluded, 'admin.html']) {
  assert.equal(sections(path).length, 0);
  assert.equal(ask(path, 'conditional').length, 0);
}
console.log('Companion passed for ' + coursePaths.size + ' readings, ' + passages + ' passages, ' +
  manifest.size + ' units (' + syllabusOnly + ' empty), ' + prompts.length +
  ' ranked questions and unrelated queries. Total packets ' + bytes + ' bytes.');
