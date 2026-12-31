/* Lecture-local extractive search. Unit files register only published passages.
 * The sparse nearest-neighbour model is fitted lazily to the selected reading.
 * There is no cross-reading fallback, query history, network or DOM dependency.
 */
(function (global) {
  'use strict';

  const readings = new Map();
  const empty = Object.freeze([]);
  const ignore = new Set(('a about again all am an and are as at be because been being between both by can ' +
    'could define definition describe did difference do does doing explain example examples for from give ' +
    'had has have help here how if in into is it its just know learn lesson let like look make many me mean ' +
    'meaning means more my of on one or our please question reading related section should show simple ' +
    'simply some tell than that the their them then there these they this those to understand us use ' +
    'using want was we were what when where which who why will with would you your').split(' '));
  const aliases = new Map(Object.entries({
    implication: 'conditional', implications: 'conditional', implies: 'conditional', imply: 'conditional',
    iff: 'biconditional', xor: 'exclusive', negating: 'negation', negate: 'negation',
    injective: 'injection', bijective: 'bijection', surjective: 'surjection',
    matrices: 'matrix', vertices: 'vertex', indices: 'index', hypotheses: 'hypothesis',
    sorting: 'sort', sorted: 'sort', failing: 'fail', failure: 'fail', fails: 'fail'
  }));

  function tokens(value) {
    const words = value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\bone[- ]to[- ]one\b/g, 'injection').replace(/\bif and only if\b/g, 'biconditional')
      .replace(/↔/g, ' biconditional ').replace(/→/g, ' conditional ').replace(/⊕/g, ' exclusive ')
      .replace(/∧/g, ' conjunction ').replace(/∨/g, ' disjunction ').replace(/¬/g, ' negation ')
      .match(/[a-z][a-z0-9]+/g) || [];
    return words.filter(word => !ignore.has(word)).map(word => {
      if (aliases.has(word)) return aliases.get(word);
      if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + 'y';
      if (word.length > 3 && !/(ss|is|us|ics)$/.test(word) && word.endsWith('s')) return word.slice(0, -1);
      return word;
    });
  }

  function fit(sections) {
    const df = new Map();
    const docs = sections.map(section => {
      const body = tokens(section.text);
      const header = tokens(section.heading.replace(/^Slide \d+ · /, ''));
      const weights = new Map();
      for (const term of body) weights.set(term, (weights.get(term) || 0) + 1);
      for (const term of new Set(header)) weights.set(term, (weights.get(term) || 0) + 1.2);
      for (const term of weights.keys()) df.set(term, (df.get(term) || 0) + 1);
      return { section, weights, body, header };
    });
    const idf = new Map();
    for (const [term, count] of df) idf.set(term, 1 + Math.log((1 + docs.length) / (1 + count)));
    for (const doc of docs) {
      let square = 0;
      for (const [term, tf] of doc.weights) {
        const weight = Math.sqrt(tf) * idf.get(term);
        doc.weights.set(term, weight);
        square += weight * weight;
      }
      doc.norm = Math.sqrt(square);
    }
    const meanNorm = docs.reduce((sum, doc) => sum + doc.norm, 0) / docs.length;
    return { docs, idf, meanNorm };
  }

  function register(packet) {
    for (const [path, rows] of Object.entries(packet)) {
      if (!Array.isArray(rows) || !rows.length || readings.has(path)) continue;
      const sections = rows.map(([heading, text, fragment]) =>
        Object.freeze({ heading, text, href: path + fragment }));
      readings.set(path, { sections: Object.freeze(sections) });
    }
  }

  function sections(path) {
    return readings.get(path)?.sections || empty;
  }

  function ask(path, question, limit = 3) {
    const reading = readings.get(path);
    if (!reading || typeof question !== 'string' || !Number.isInteger(limit) || limit <= 0) return [];
    const input = question.slice(0, 512).trim();
    const count = /\bhow many\b/i.test(input);
    const definition = /^(?:what (?:is|are|does)|define|definition|explain)\b/i.test(input);
    const query = [...new Set(tokens(input))].slice(0, 24);
    if (!query.length) return [];
    if (!reading.model) reading.model = fit(reading.sections);
    const { docs, idf, meanNorm } = reading.model;
    // Some short logic readings describe the rows without repeating the
    // lecture title in the body of the section.
    if (path.startsWith('Discrete Mathematics/') && /\btruth tables?\b/i.test(input) &&
        query.includes('truth') && query.includes('table') && !idf.has('table') && idf.has('row') && idf.has('truth')) {
      query.splice(query.indexOf('truth'), 1);
      query.splice(query.indexOf('table'), 1);
      if (!query.includes('row')) query.push('row');
    }
    const known = query.filter(term => idf.has(term));
    // Do not answer a different question just because a generic word overlaps.
    if (known.length < query.length * 0.6) return [];
    const ranked = [];
    for (const doc of docs) {
      const matched = known.filter(term => doc.weights.has(term));
      const exactHeader = matched.length === query.length && query.every(term => doc.header.includes(term)) &&
        doc.header.length === query.length;
      if (matched.length < query.length * 0.6 || (!exactHeader && !matched.some(term => doc.body.includes(term)))) continue;
      // Pivoted cosine similarity limits the bias towards very short captions.
      // Query length is constant across candidates, so its norm cancels out.
      const dot = matched.reduce((sum, term) => sum + doc.weights.get(term) * idf.get(term), 0);
      let boost = matched.includes(doc.body[0]) ? 1.2 : 1;
      if (exactHeader) boost *= 1.5;
      if (definition && matched.includes(doc.body[0]) &&
          /\b(?:is|are|means|refers to)\b/i.test(doc.section.text.slice(0, 75))) boost *= 2.3;
      if (count || /\btruth tables?\b/i.test(input)) {
        if (/\d[\^×+]|[=^]\d|\d+ (?:rows|ways|choices|values)\b/i.test(doc.section.text)) boost *= 2;
      }
      if (known.some(term => doc.section.text.toLowerCase().includes(term))) boost *= 1.3;
      const phrase = known.length > 1 && [doc.body, doc.header].some(words =>
        words.some((_, i) => known.every((term, j) => words[i + j] === term)));
      const score = dot / (0.5 * doc.norm + 0.5 * meanNorm) * boost * (phrase ? 1.25 : 1);
      ranked.push({ score, section: doc.section });
    }
    ranked.sort((a, b) => b.score - a.score);
    return ranked.slice(0, limit).map(result => result.section);
  }

  global.portalCompanion = Object.freeze({ register, sections, ask });
})(window);
