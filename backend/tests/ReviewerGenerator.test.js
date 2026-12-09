// QA tests for the file-only rule.  Run with:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/models/ReviewerGenerator');

const SECTION = {
  heading: 'Computer Hardware',
  content: [
    'The Central Processing Unit (CPU) is the part of the computer that executes instructions.',
    'Random Access Memory (RAM) is a volatile memory that stores data while the computer is on.',
    'A compiler is a program that translates source code into machine code.',
    '• Input devices: hardware used to send data to a computer, such as a keyboard.',
    'A group of instructions that performs one task is called a function.',
    'The first electronic general-purpose computer, ENIAC, was completed in 1945.',
    'It used thousands of vacuum tubes.',
  ].join('\n'),
};

test('every summary sentence, key point, and flashcard is found in the section text', () => {
  const r = G.generateForSection(SECTION);
  assert.ok(r.summary, 'summary is generated');
  for (const sentence of G.splitSentences(r.summary)) {
    assert.ok(G.isGrounded({ kind: 'sentence', text: sentence.text }, SECTION.content), `summary: ${sentence.text}`);
  }
  for (const kp of r.keyPoints) assert.ok(G.isGrounded({ kind: 'sentence', text: kp }, SECTION.content), `key point: ${kp}`);
  assert.ok(r.flashcards.length > 0, 'flashcards are generated');
  for (const c of r.flashcards) assert.ok(G.isGrounded(c, SECTION.content), `card: ${c.front} -> ${c.back}`);
});

test('an item that is not in the file is rejected by the grounding check', () => {
  assert.equal(G.isGrounded({ kind: 'sentence', text: 'The GPU renders graphics.' }, SECTION.content), false);
  assert.equal(G.isGrounded({ type: 'definition', front: 'Compiler', back: 'A program made by Microsoft.' }, SECTION.content), false);
  assert.equal(G.isGrounded({ type: 'fact', front: 'ENIAC was completed in _____.', back: '1946' }, SECTION.content), false);
  assert.equal(G.isGrounded({ type: 'fact', front: 'No blank here.', back: '1945' }, SECTION.content), false);
});

test('flashcards use the three card types from the schema', () => {
  const r = G.generateForSection(SECTION);
  const types = new Set(r.flashcards.map((c) => c.type));
  for (const t of types) assert.ok(['definition', 'term', 'fact'].includes(t));
  assert.ok(r.flashcards.some((c) => c.type === 'definition' && c.front === 'Compiler'));
  assert.ok(r.flashcards.some((c) => c.type === 'definition' && c.front === 'Function'));
  assert.ok(r.flashcards.some((c) => c.type === 'term' && c.front === 'CPU' && c.back === 'Central Processing Unit'));
  assert.ok(r.flashcards.some((c) => c.type === 'fact' && c.back === '1945'));
  assert.ok(r.flashcards.length <= G.LIMITS.cardsMax);
});

test('output is the same every time (no randomness)', () => {
  assert.deepEqual(G.generateForSection(SECTION), G.generateForSection(SECTION));
});

test('nothing is invented for empty or tiny sections', () => {
  assert.deepEqual(G.generateForSection({ heading: 'Empty', content: '' }), { summary: null, keyPoints: [], flashcards: [] });
  const r = G.generateForSection({ heading: null, content: 'Module 2' });
  assert.equal(r.flashcards.length, 0);
});

test('pronoun sentences are not turned into definitions', () => {
  assert.equal(G.findDefinition('It is a very important topic for the exam.'), null);
  assert.equal(G.findDefinition('This is the reason we study cells.'), null);
  assert.deepEqual(G.findDefinition('Osmosis refers to the movement of water across a membrane.'), {
    term: 'Osmosis',
    definition: 'the movement of water across a membrane.',
  });
});

test('acronyms must match the initials of the words before them', () => {
  assert.deepEqual(G.findAcronyms('A Local Area Network (LAN) covers a small area.'), [{ acronym: 'LAN', expansion: 'Local Area Network' }]);
  assert.deepEqual(G.findAcronyms('Results are shown in the table (see Figure 2).'), []);
});

test('sentence splitting keeps abbreviations and decimals together', () => {
  const s = G.splitSentences('Dr. Rizal wrote it, e.g. in 1887. The value is 3.14 exactly. Done.').map((x) => x.text);
  assert.deepEqual(s, ['Dr. Rizal wrote it, e.g. in 1887.', 'The value is 3.14 exactly.', 'Done.']);
});

test('search returns no matches for a term that is not in the file', () => {
  const sections = [{ id: 1, heading: 'The Cell', content: 'The cell is the basic unit of life.' }];
  assert.equal(G.searchSections(sections, 'photosynthesis').length, 0);
  assert.equal(G.searchSections(sections, 'cel').length, 0, 'partial words do not match');
  assert.equal(G.searchSections(sections, 'cells').length, 0, 'a plural query does not match the singular');
  assert.equal(G.searchSections(sections, 'CELL')[0].matchCount, 2, 'case-insensitive, heading included');
  assert.equal(G.searchSections(sections, 'unit  of   life')[0].matchCount, 1);
  assert.equal(G.searchSections(sections, '(.*').length, 0, 'regex characters are treated as text');
});
