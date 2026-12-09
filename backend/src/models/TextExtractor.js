// Reads an uploaded study file and splits its text into ordered sections.
// Runs fully on the local server: no internet and no outside services are used.
// Output: [{ position, heading, pageNumber, content }]
const fs = require('fs/promises');
const AdmZip = require('adm-zip');
const mammoth = require('mammoth');

const MAX_SECTION_CHARS = 8000;    // keeps each section editable through PUT /api/sections/:id
const MIN_SECTION_CHARS = 40;      // smaller sections are merged into the previous one
const MAX_TOTAL_CHARS = 2_000_000; // about 1,000 pages of text
const MAX_ZIP_BYTES = 200 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 5000;

class ExtractionError extends Error {
  constructor(message, code = 'EXTRACTION_FAILED') {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------- helpers

const BULLET_RE = /^\s*(?:[•●○◦▪▫■□‣⁃►▶✓✔➢➤*]|[-–—](?=\s)|\(?\d{1,2}[.)](?=\s)|\(?[a-z][.)](?=\s))\s*/;

function cleanLine(s) {
  return String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeFromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => safeFromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function safeFromCodePoint(n) {
  try {
    return String.fromCodePoint(n);
  } catch {
    return '';
  }
}

const MINOR_WORDS = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'in', 'on', 'to', 'for', 'with', 'at', 'by', 'vs', 'from', 'as', 'into', 'its']);

function isTitleCase(text) {
  const words = text.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (!words.length) return false;
  const major = words.filter((w, i) => i === 0 || !MINOR_WORDS.has(w.toLowerCase()));
  const capped = major.filter((w) => /^[^A-Za-z]*[A-Z0-9]/.test(w));
  return capped.length / major.length >= 0.8;
}

/**
 * Text-only heading test, shared by PDF, TXT, and DOCX.
 * strict = true skips the Title Case rule (used when the format already marks headings).
 */
function looksLikeHeading(line, { strict = false, context = true } = {}) {
  const t = line.trim();
  if (!t || t.length > 100) return false;
  if (/^#{1,6}\s+\S/.test(t)) return true;
  if (BULLET_RE.test(t) && !/^\d+[.)]\s+[A-Z]/.test(t)) return false; // list items are not headings
  if (/[.,;!?]["')\]]?$/.test(t)) return false;
  if (/\S:\S*\s+\S/.test(t)) return false; // "Label: value" lines are not headings
  const words = t.split(/\s+/);
  if (words.length > 12) return false;
  if (/^(chapter|lesson|module|unit|part|topic|section|week)\s+(\d+|[ivxlc]+)\b/i.test(t)) return true;
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase() && words.length <= 10) return true;
  if (/^(\d+(\.\d+)+|[IVX]+\.)\s+[A-Z]/.test(t) && words.length <= 10) return true;
  if (strict || !context) return false;
  const body = t.replace(/^\d+[.)]\s+/, '').replace(/:$/, '');
  return words.length <= 8 && body.length >= 3 && isTitleCase(body);
}

function cleanHeading(text) {
  return cleanLine(text.replace(/^#{1,6}\s+/, '').replace(/\s*:$/, '')).slice(0, 255);
}

/**
 * Builds sections from a flat list of blocks.
 * block: { kind: 'heading' | 'text', text, page }
 */
function buildSections(blocks, { defaultHeading } = {}) {
  const sections = [];
  let current = null;
  let pendingHeading = null; // heading(s) that have no content yet
  let pendingPage = null;
  let pendingParts = 0;
  let pendingLines = []; // headings from a long run of headings, kept as text

  const start = (heading, page) => {
    current = { heading, pageNumber: page ?? null, lines: [] };
    sections.push(current);
  };

  for (const b of blocks) {
    const text = cleanLine(b.text);
    if (!text) continue;
    if (b.kind === 'heading') {
      const h = cleanHeading(text);
      if (!h) continue;
      // Two consecutive headings ("CHAPTER 1" then "Introduction") become one heading.
      // Earlier ones in a longer run are kept as text so headings stay short.
      if (pendingHeading != null && pendingParts >= 2) {
        pendingLines.push(pendingHeading);
        pendingHeading = null;
        pendingParts = 0;
      }
      pendingHeading = pendingHeading != null ? `${pendingHeading}: ${h}`.slice(0, 255) : h;
      pendingParts++;
      if (pendingPage == null) pendingPage = b.page ?? null;
      continue;
    }
    if (pendingHeading != null || !current) {
      start(pendingHeading, pendingHeading != null || pendingLines.length ? pendingPage : b.page);
      current.lines.push(...pendingLines);
      pendingHeading = null;
      pendingPage = null;
      pendingParts = 0;
      pendingLines = [];
    }
    current.lines.push(text);
  }
  if (pendingHeading != null) {
    // A heading at the very end with no text under it: keep it as text of the last section.
    if (!current) start(null, pendingPage);
    current.lines.push(...pendingLines, pendingHeading);
  }

  // Merge sections that are too small to review on their own.
  const merged = [];
  for (const s of sections) {
    const content = s.lines.join('\n');
    const prev = merged[merged.length - 1];
    if (prev && content.length < MIN_SECTION_CHARS) {
      if (s.heading) prev.lines.push(s.heading);
      prev.lines.push(...s.lines);
    } else {
      merged.push(s);
    }
  }

  // Split sections that are too long to edit comfortably, at line boundaries.
  const out = [];
  for (const s of merged) {
    const parts = [];
    let buf = [];
    let len = 0;
    for (const line of s.lines) {
      for (const piece of splitLongLine(line)) {
        if (len + piece.length + 1 > MAX_SECTION_CHARS && buf.length) {
          parts.push(buf);
          buf = [];
          len = 0;
        }
        buf.push(piece);
        len += piece.length + 1;
      }
    }
    if (buf.length) parts.push(buf);
    parts.forEach((lines, i) => {
      const base = s.heading || defaultHeading || null;
      const heading = parts.length > 1 && base ? `${base} (part ${i + 1})`.slice(0, 255) : base;
      out.push({ heading, pageNumber: s.pageNumber, content: lines.join('\n') });
    });
  }

  return out.map((s, i) => ({ position: i + 1, ...s }));
}

function splitLongLine(line) {
  if (line.length <= MAX_SECTION_CHARS) return [line];
  const pieces = [];
  let rest = line;
  while (rest.length > MAX_SECTION_CHARS) {
    let cut = rest.lastIndexOf('. ', MAX_SECTION_CHARS);
    if (cut < MAX_SECTION_CHARS / 2) cut = rest.lastIndexOf(' ', MAX_SECTION_CHARS);
    if (cut <= 0) cut = MAX_SECTION_CHARS;
    pieces.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1);
  }
  if (rest.trim()) pieces.push(rest.trim());
  return pieces;
}

/**
 * Joins hard-wrapped lines back into paragraphs.
 * lines: [{ text, page, heading? }] -> blocks for buildSections
 */
function reflow(lines) {
  const blocks = [];
  let para = null;
  const flush = () => {
    if (para) blocks.push(para);
    para = null;
  };
  for (const l of lines) {
    if (l.blank) {
      flush();
      continue;
    }
    if (l.heading) {
      flush();
      blocks.push({ kind: 'heading', text: l.text, page: l.page });
      continue;
    }
    const isBullet = BULLET_RE.test(l.text);
    if (para && !isBullet) {
      const prev = para.text;
      if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(l.text)) {
        para.text = prev.slice(0, -1) + l.text; // re-join a hyphenated word
        continue;
      }
      if (!/[.!?:;]["')\]]?$/.test(prev) || /^[a-z(]/.test(l.text)) {
        para.text = `${prev} ${l.text}`;
        continue;
      }
    }
    flush();
    para = { kind: 'text', text: l.text, page: l.page };
  }
  flush();
  return blocks;
}

function checkZip(buffer, requiredEntry, label) {
  let zip;
  try {
    zip = new AdmZip(buffer);
  } catch {
    throw new ExtractionError(`This ${label} file is damaged or is not a real ${label} file.`, 'INVALID_FILE');
  }
  const entries = zip.getEntries();
  if (entries.length > MAX_ZIP_ENTRIES) throw new ExtractionError(`This ${label} file is too complex to read.`, 'INVALID_FILE');
  const total = entries.reduce((sum, e) => sum + (e.header.size || 0), 0);
  if (total > MAX_ZIP_BYTES) throw new ExtractionError(`This ${label} file is too large to read.`, 'INVALID_FILE');
  if (!zip.getEntry(requiredEntry)) {
    throw new ExtractionError(`This ${label} file is damaged or is not a real ${label} file.`, 'INVALID_FILE');
  }
  return zip;
}

// ---------------------------------------------------------------- TXT

function extractTxt(buffer) {
  if (buffer.includes(0)) throw new ExtractionError('This TXT file contains binary data, not text.', 'INVALID_FILE');
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 20 && bad > text.length / 100) {
    throw new ExtractionError('This TXT file is not saved as UTF-8 text. Save it as UTF-8 and upload it again.', 'INVALID_FILE');
  }
  const raw = text.split(/\r\n|\r|\n/).map(cleanLine);
  const lines = raw.map((t, i) => {
    if (!t) return { blank: true };
    const prevBlank = i === 0 || !raw[i - 1];
    const next = raw[i + 1];
    const heading =
      /^#{1,6}\s+\S/.test(t) ||
      (prevBlank && next !== undefined && looksLikeHeading(t, { context: !next || /^[A-Z0-9"'(•*-]/.test(next) }));
    return { text: t, page: null, heading };
  });
  return buildSections(reflow(lines));
}

// ---------------------------------------------------------------- PDF

let pdfjsPromise = null;
function loadPdfjs() {
  // pdfjs-dist ships as an ES module, so it is loaded with a dynamic import.
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

async function extractPdf(buffer) {
  if (buffer.subarray(0, 1024).indexOf('%PDF-') === -1) {
    throw new ExtractionError('This PDF file is damaged or is not a real PDF file.', 'INVALID_FILE');
  }
  const pdfjs = await loadPdfjs();
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      stopAtErrors: false,
      verbosity: 0,
    }).promise;
  } catch (err) {
    if (err && err.name === 'PasswordException') {
      throw new ExtractionError('This PDF is password-protected. Remove the password and upload it again.', 'INVALID_FILE');
    }
    throw new ExtractionError('This PDF file is damaged and cannot be read.', 'INVALID_FILE');
  }

  try {
    // 1. Collect lines with their font size.
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const lines = [];
      let cur = null;
      let lastY = null;
      for (const item of tc.items) {
        if (typeof item.str !== 'string') continue;
        const y = item.transform ? item.transform[5] : null;
        const size = item.transform ? Math.hypot(item.transform[2], item.transform[3]) || item.height || 0 : item.height || 0;
        if (cur && lastY != null && y != null && Math.abs(y - lastY) > Math.max(2, size * 0.5)) {
          lines.push(cur);
          cur = null;
        }
        if (!cur) cur = { text: '', size: 0, page: p };
        cur.text += item.str;
        if (item.str.trim()) cur.size = Math.max(cur.size, size);
        if (y != null) lastY = y;
        if (item.hasEOL) {
          lines.push(cur);
          cur = null;
          lastY = null;
        }
      }
      if (cur) lines.push(cur);
      pages.push(lines.map((l) => ({ ...l, text: cleanLine(l.text) })).filter((l) => l.text));
      page.cleanup();
    }

    const allLines = pages.flat();
    const charCount = allLines.reduce((n, l) => n + l.text.replace(/\s/g, '').length, 0);
    if (charCount < 20) {
      throw new ExtractionError(
        'No selectable text was found in this PDF. It may be a scanned document. Scanned file reading (OCR) is not available yet.',
        'NO_TEXT'
      );
    }

    // 2. Remove running headers/footers and page numbers (lines repeated on many pages).
    const key = (t) => t.toLowerCase().replace(/\d+/g, '#');
    const seen = new Map();
    pages.forEach((lines) => {
      new Set(lines.map((l) => key(l.text))).forEach((k) => seen.set(k, (seen.get(k) || 0) + 1));
    });
    const repeatLimit = Math.max(3, Math.ceil(pages.length * 0.5));
    const isNoise = (t) =>
      /^(page\s*)?#(\s*(of|\/)\s*#)?$/i.test(key(t)) || (pages.length >= 3 && seen.get(key(t)) >= repeatLimit);

    // 3. Find the body font size (the size used by most characters).
    const bySize = new Map();
    allLines.forEach((l) => {
      const s = Math.round(l.size * 2) / 2;
      bySize.set(s, (bySize.get(s) || 0) + l.text.length);
    });
    const bodySize = [...bySize.entries()].sort((a, b) => b[1] - a[1])[0][0] || 0;

    // 4. Mark headings: clearly larger font, or heading-like text.
    const lines = [];
    pages.forEach((pageLines) => {
      const kept = pageLines.filter((l) => !isNoise(l.text));
      kept.forEach((l, i) => {
        const next = kept[i + 1];
        const bigger = bodySize > 0 && l.size >= bodySize * 1.15 && l.text.length <= 120 && !/[.,;]$/.test(l.text);
        const textual = looksLikeHeading(l.text, { context: !next || /^[A-Z0-9"'(•*-]/.test(next.text) });
        lines.push({ text: l.text, page: l.page, heading: bigger || textual });
      });
    });

    return buildSections(reflow(lines));
  } finally {
    await doc.destroy();
  }
}

// ---------------------------------------------------------------- DOCX

// Many student handouts use bold paragraphs instead of Word heading styles.
function isBoldHeading(text) {
  return text.length <= 100 && text.split(/\s+/).length <= 12 && !/[.,;!?]["')\]]?$/.test(text);
}

const BLOCK_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'td', 'th', 'ul', 'ol', 'table', 'tr']);

async function extractDocx(buffer) {
  checkZip(buffer, 'word/document.xml', 'DOCX');
  let html;
  try {
    const result = await mammoth.convertToHtml(
      { buffer },
      { convertImage: mammoth.images.imgElement(() => ({ src: '' })) } // images are skipped, not embedded
    );
    html = result.value;
  } catch {
    throw new ExtractionError('This DOCX file is damaged and cannot be read.', 'INVALID_FILE');
  }

  const blocks = [];
  let cur = null;
  let boldDepth = 0;
  const flush = () => {
    if (cur) {
      const text = cleanLine(decodeEntities(cur.text));
      if (text) {
        const mostlyBold = cur.chars > 0 && cur.boldChars / cur.chars >= 0.9;
        let kind = 'text';
        if (/^h[1-6]$/.test(cur.tag) && text.length <= 150) kind = 'heading';
        else if (cur.tag === 'p' && (mostlyBold ? isBoldHeading(text) : looksLikeHeading(text, { strict: true }))) kind = 'heading';
        blocks.push({ kind, text: cur.tag === 'li' ? `• ${text}` : text, page: null });
      }
    }
    cur = null;
  };

  const tokenRe = /<(\/?)([a-zA-Z0-9]+)[^>]*?(\/?)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(html))) {
    const [, closing, rawTag, selfClosing, text] = m;
    if (text !== undefined) {
      if (!cur) cur = { tag: 'p', text: '', chars: 0, boldChars: 0 };
      cur.text += text;
      const n = text.replace(/\s/g, '').length;
      cur.chars += n;
      if (boldDepth > 0) cur.boldChars += n;
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (tag === 'br') {
      if (cur) cur.text += ' ';
    } else if (tag === 'strong' || tag === 'b') {
      if (!selfClosing) boldDepth = Math.max(0, boldDepth + (closing ? -1 : 1));
    } else if (BLOCK_TAGS.has(tag)) {
      flush();
      if (!closing && !selfClosing && !['ul', 'ol', 'table', 'tr'].includes(tag)) {
        cur = { tag, text: '', chars: 0, boldChars: 0 };
      }
    }
  }
  flush();
  return buildSections(blocks);
}

// ---------------------------------------------------------------- PPTX

function xmlParagraphs(xml) {
  const out = [];
  const re = /<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g;
  let m;
  while ((m = re.exec(xml))) {
    const inner = (m[1] ?? m[2]).replace(/<a:br\s*\/>/g, '<a:t> </a:t>');
    const runs = [...inner.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t\s[^>]*>([\s\S]*?)<\/a:t>/g)].map((r) => r[1] ?? r[2]);
    const text = cleanLine(decodeEntities(runs.join('')));
    if (text) out.push(text);
  }
  return out;
}

function shapes(xml) {
  return xml.match(/<p:sp>[\s\S]*?<\/p:sp>|<p:sp\s[^>]*>[\s\S]*?<\/p:sp>/g) || [];
}

function placeholderType(shapeXml) {
  const m = shapeXml.match(/<p:ph\b[^>]*?\btype="([^"]+)"/);
  if (m) return m[1];
  return /<p:ph\b/.test(shapeXml) ? 'body' : null;
}

function relsMap(zip, relsPath) {
  const entry = zip.getEntry(relsPath);
  const map = new Map();
  if (!entry) return map;
  const xml = entry.getData().toString('utf8');
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = (m[0].match(/\bId="([^"]+)"/) || [])[1];
    const target = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) map.set(id, target);
  }
  return map;
}

function resolvePath(baseDir, target) {
  const parts = `${baseDir}/${target}`.split('/');
  const out = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p && p !== '.') out.push(p);
  }
  return out.join('/');
}

function extractPptx(buffer) {
  const zip = checkZip(buffer, 'ppt/presentation.xml', 'PPTX');
  const presXml = zip.getEntry('ppt/presentation.xml').getData().toString('utf8');
  const presRels = relsMap(zip, 'ppt/_rels/presentation.xml.rels');

  // Slide order comes from presentation.xml, not from the file names.
  let slidePaths = [...presXml.matchAll(/<p:sldId\b[^>]*?r:id="([^"]+)"/g)]
    .map((m) => presRels.get(m[1]))
    .filter(Boolean)
    .map((t) => resolvePath('ppt', t));
  if (!slidePaths.length) {
    slidePaths = zip
      .getEntries()
      .map((e) => e.entryName)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  }

  const blocks = [];
  slidePaths.forEach((slidePath, idx) => {
    const entry = zip.getEntry(slidePath);
    if (!entry) return;
    const slideNo = idx + 1;
    const xml = entry.getData().toString('utf8');
    let title = '';
    let body = xml;
    for (const sp of shapes(xml)) {
      const type = placeholderType(sp);
      if (type === 'title' || type === 'ctrTitle') {
        if (!title) title = xmlParagraphs(sp).join(' ');
        body = body.replace(sp, '');
      } else if (['sldNum', 'dt', 'ftr', 'hdr'].includes(type)) {
        body = body.replace(sp, '');
      }
    }
    blocks.push({ kind: 'heading', text: title || `Slide ${slideNo}`, page: slideNo });
    xmlParagraphs(body).forEach((text) => blocks.push({ kind: 'text', text, page: slideNo }));

    // Speaker notes are part of the file, so they are included under the slide.
    const dir = slidePath.slice(0, slidePath.lastIndexOf('/'));
    const name = slidePath.slice(slidePath.lastIndexOf('/') + 1);
    const notesTarget = [...relsMap(zip, `${dir}/_rels/${name}.rels`).values()].find((t) => /notesSlide/.test(t));
    const notesEntry = notesTarget && zip.getEntry(resolvePath(dir, notesTarget));
    if (notesEntry) {
      const notes = shapes(notesEntry.getData().toString('utf8'))
        .filter((sp) => placeholderType(sp) === 'body')
        .flatMap(xmlParagraphs);
      if (notes.length) {
        blocks.push({ kind: 'text', text: 'Speaker notes:', page: slideNo });
        notes.forEach((text) => blocks.push({ kind: 'text', text, page: slideNo }));
      }
    }
  });
  return buildSections(blocks);
}

// ---------------------------------------------------------------- entry point

const EXTRACTORS = { pdf: extractPdf, docx: extractDocx, pptx: extractPptx, txt: extractTxt };

/** Reads the file at filePath (type: pdf | docx | pptx | txt) and returns its sections. */
async function extract(filePath, fileType) {
  const fn = EXTRACTORS[fileType];
  if (!fn) throw new ExtractionError('Only PDF, DOCX, PPTX, and TXT files are supported.', 'UNSUPPORTED_TYPE');
  const buffer = await fs.readFile(filePath);
  const sections = await fn(buffer);

  const total = sections.reduce((n, s) => n + s.content.length, 0);
  if (!sections.length || total < 20) {
    throw new ExtractionError('No readable text was found in this file.', 'NO_TEXT');
  }
  if (total > MAX_TOTAL_CHARS) {
    throw new ExtractionError('This file has too much text. Split it into smaller files and upload them separately.', 'TOO_LARGE');
  }
  return sections;
}

module.exports = { extract, ExtractionError, buildSections, looksLikeHeading, MAX_SECTION_CHARS };
