// QA tests for content extraction (TXT is used because it needs no sample documents).  Run with:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { extract, ExtractionError } = require('../src/models/TextExtractor');

function tmpFile(name, data) {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reviewer-')), name);
  fs.writeFileSync(p, data);
  return p;
}

test('TXT headings split the file into sections, and wrapped lines are joined', async () => {
  const file = tmpFile(
    'notes.txt',
    'PHOTOSYNTHESIS\n\nPhotosynthesis is the process by which plants make food\nusing sunlight and water.\n\n## The Calvin Cycle\n\nThe Calvin cycle happens in the stroma and produces glucose.\n'
  );
  const sections = await extract(file, 'txt');
  assert.equal(sections.length, 2);
  assert.equal(sections[0].heading, 'PHOTOSYNTHESIS');
  assert.equal(sections[0].content, 'Photosynthesis is the process by which plants make food using sunlight and water.');
  assert.equal(sections[1].heading, 'The Calvin Cycle');
  assert.deepEqual(sections.map((s) => s.position), [1, 2]);
});

test('files with no text, binary data, or a fake format are rejected', async () => {
  await assert.rejects(extract(tmpFile('a.txt', 'hi'), 'txt'), (e) => e instanceof ExtractionError && e.code === 'NO_TEXT');
  await assert.rejects(extract(tmpFile('b.txt', Buffer.from([0x41, 0x00, 0x42])), 'txt'), (e) => e.code === 'INVALID_FILE');
  await assert.rejects(extract(tmpFile('c.pdf', 'not a pdf'), 'pdf'), (e) => e.code === 'INVALID_FILE');
  await assert.rejects(extract(tmpFile('d.docx', 'not a zip'), 'docx'), (e) => e.code === 'INVALID_FILE');
  await assert.rejects(extract(tmpFile('e.pptx', 'not a zip'), 'pptx'), (e) => e.code === 'INVALID_FILE');
  await assert.rejects(extract(tmpFile('f.png', 'x'), 'image'), (e) => e.code === 'UNSUPPORTED_TYPE');
});
