// Reviewer generator (Model layer) - the file-only rule lives here.
//
// Turns ONE section's text into a summary, key points, and flashcards.
//  - Uses only the text passed in. No internet, no outside AI, no built-in knowledge base.
//  - Every output is extractive: it is copied from sentences in the section, never written from scratch.
//    The only changes allowed are capitalizing the first letter and adding a final period.
//  - Every item is checked against the section text before it is returned (isGrounded).
//    An item with no matching passage is discarded.
//  - Deterministic: the same text always gives the same reviewer.

const LIMITS = {
  summaryMin: 2,
  summaryMax: 5,
  keyPointsMax: 5,
  definitionsMax: 6,
  termsMax: 3,
  factsMax: 4,
  cardsMax: 10,
};

const STOPWORDS = new Set(
  `a about above after again against all also am an and any are aren't as at be because been before being below
  between both but by can cannot could couldn't did didn't do does doesn't doing don't down during each either
  etc few for from further get gets got had hadn't has hasn't have haven't having he her here hers herself him
  himself his how however i if in into is isn't it it's its itself just let's like made make makes many may me
  might more most much must my myself no nor not now of off often on once one only or other others our ours
  ourselves out over own per same shall she should shouldn't since so some such than that that's the their
  theirs them themselves then there there's these they this those through thus to too toward under until up upon
  us use used uses using very via was wasn't we were weren't what when where whether which while who whom whose
  why will with within without won't would wouldn't yet you your yours yourself yourselves e.g i.e`.split(/\s+/)
);

// Words that cannot be the subject of a definition ("It is a ...", "This is the ...").
const NOT_A_TERM = new Set([
  'it', 'this', 'that', 'these', 'those', 'there', 'they', 'he', 'she', 'we', 'you', 'i', 'here', 'what', 'which',
  'who', 'one', 'each', 'some', 'many', 'most', 'all', 'such', 'another', 'other', 'both', 'its', 'their', 'his',
  'her', 'our', 'your', 'my', 'answer', 'example', 'examples', 'note', 'notes', 'remember', 'tip', 'question',
  'source', 'reference', 'references', 'figure', 'table', 'speaker notes', 'objective', 'objectives', 'activity',
  'reminder', 'important', 'instructions', 'direction', 'directions', 'step', 'result', 'reason', 'problem', 'goal',
]);

const ABBREVIATIONS = new Set([
  'e.g.', 'i.e.', 'etc.', 'vs.', 'mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'sr.', 'jr.', 'st.', 'no.', 'fig.', 'figs.',
  'eq.', 'approx.', 'ca.', 'cf.', 'al.', 'inc.', 'ltd.', 'co.', 'corp.', 'dept.', 'jan.', 'feb.', 'mar.', 'apr.',
  'jun.', 'jul.', 'aug.', 'sep.', 'sept.', 'oct.', 'nov.', 'dec.', 'p.', 'pp.', 'vol.', 'ch.', 'sec.', 'min.', 'max.',
]);

const LEADING_MARKER_RE = /^\s*(?:[•●○◦▪▫■□‣⁃►▶✓✔➢➤*]|[-–—](?=\s)|\(?\d{1,2}[.)](?=\s)|\(?[a-z][.)](?=\s))\s*/;
const BLANK = '_____';

// ---------------------------------------------------------------- text utilities

/** Lowercase, straight quotes, single spaces, no trailing punctuation. Used to compare text with the source. */
function normalize(s) {
  return String(s)
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s.!?;:,]+$/, '');
}

function wordsOf(s) {
  return s.split(/\s+/).filter(Boolean);
}

function stem(word) {
  let w = word.replace(/'s$/, '');
  if (w.length > 5 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function contentTerms(s) {
  return (s.toLowerCase().match(/[a-z0-9\u00C0-\u024F][a-z0-9\u00C0-\u024F'-]*/g) || [])
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function withPeriod(s) {
  return /[.!?]["')\]]?$/.test(s) ? s : `${s}.`;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits section text into sentences. Each line is split separately; a bullet line is one sentence. */
function splitSentences(content) {
  const out = [];
  String(content)
    .split(/\n+/)
    .forEach((rawLine, lineIndex) => {
      const isBullet = LEADING_MARKER_RE.test(rawLine);
      const line = rawLine.replace(LEADING_MARKER_RE, '').replace(/\s+/g, ' ').trim();
      if (!line) return;
      const words = wordsOf(line);
      let buf = [];
      words.forEach((w, i) => {
        buf.push(w);
        const next = words[i + 1];
        const lower = w.toLowerCase().replace(/["')\]]+$/, '');
        const endsSentence = /[.!?]["')\]]*$/.test(w);
        if (!endsSentence || !next) return;
        const isAbbrev =
          (ABBREVIATIONS.has(lower) && !(lower === 'etc.' && /^[A-Z]/.test(next))) ||
          /^[A-Z]\.$/.test(w) ||
          /^([a-z]\.){2,}$/i.test(lower);
        if (isAbbrev) return;
        if (!/^["'(\[]?[A-Z0-9\u00C0-\u00DE]/.test(next)) return;
        out.push({ text: buf.join(' '), lineIndex, isBullet });
        buf = [];
      });
      if (buf.length) out.push({ text: buf.join(' '), lineIndex, isBullet });
    });
  return out.map((s, index) => ({ ...s, index, wordCount: wordsOf(s.text).length }));
}

// ---------------------------------------------------------------- scoring

const DEFINITION_HINT_RE = /\b(is|are) (a|an|the)\b|\b(refers? to|is defined as|are defined as|is called|are called|means|stands for)\b/i;

function scoreSentences(sentences, heading) {
  const tf = new Map();
  sentences.forEach((s) => contentTerms(s.text).forEach((t) => tf.set(t, (tf.get(t) || 0) + 1)));
  const maxTf = Math.max(1, ...tf.values());
  const headingTerms = new Set(contentTerms(heading || ''));

  sentences.forEach((s) => {
    const terms = [...new Set(contentTerms(s.text))];
    let score = terms.reduce((sum, t) => sum + tf.get(t) / maxTf, 0) / Math.sqrt(Math.max(terms.length, 1));
    score += terms.filter((t) => headingTerms.has(t)).length * 0.25;
    if (DEFINITION_HINT_RE.test(s.text)) score += 0.5;
    if (/\d/.test(s.text)) score += 0.1;
    if (s.index === 0) score += 0.2;
    if (s.wordCount < 5) score *= 0.4;
    if (s.wordCount > 45) score *= 0.6;
    if (/\?["')\]]?$/.test(s.text)) score *= 0.3;
    if (/:$/.test(s.text)) score *= 0.3;
    if (/^(it|this|that|they|these|those|he|she|its|their)\b/i.test(s.text)) score *= 0.6; // needs the previous sentence
    s.score = score;
  });
  return tf;
}

function topByScore(list, n) {
  return [...list]
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, n)
    .sort((a, b) => a.index - b.index);
}

// ---------------------------------------------------------------- flashcard rules

function cleanTerm(raw) {
  let t = raw
    .trim()
    .replace(/^["'“‘]+|["'”’]+$/g, '')
    .replace(/^(?:an?|the)\s+/i, '')
    .trim();
  if (/^\(.*\)$/.test(t)) t = t.slice(1, -1).trim();
  if ((t.match(/\(/g) || []).length !== (t.match(/\)/g) || []).length) return null;
  const words = wordsOf(t);
  if (!t || words.length > 6 || t.length > 60) return null;
  if (!/[A-Za-z\u00C0-\u024F]/.test(t)) return null;
  const lower = t.toLowerCase();
  if (NOT_A_TERM.has(lower) || NOT_A_TERM.has(words[0].toLowerCase())) return null;
  if (STOPWORDS.has(words[words.length - 1].toLowerCase())) return null;
  if (/[,;]/.test(t)) return null;
  return t;
}

function cleanDefinition(raw) {
  const d = raw.trim().replace(/^[:\-–—,\s]+/, '');
  return wordsOf(d).length >= 3 ? d : null;
}

/** "Term: meaning", "Term - meaning", "X is a ...", "X refers to ...", "A ... is called X". */
function findDefinition(sentenceText) {
  const s = sentenceText.trim();

  // Glossary style: "Compiler: a program that ..." or "Compiler - a program that ..."
  let m = s.match(/^([^:–—]{2,60}?)\s*(?::|\s[-–—]\s)\s*(.{8,})$/);
  if (m) {
    const term = cleanTerm(m[1]);
    const def = cleanDefinition(m[2]);
    if (term && def) return { term, definition: def };
  }

  // Reverse: "A group of similar cells is called a tissue."
  m = s.match(/^(.{12,}?)\s+(?:is|are)\s+(?:also\s+)?(?:called|termed|referred to as)\s+(.{2,60}?)[.!]?$/i);
  if (m) {
    const term = cleanTerm(m[2]);
    const def = cleanDefinition(m[1]);
    if (term && def && !/^(it|this|that|these|those|they)\b/i.test(m[1])) return { term, definition: def };
  }

  // Forward: "A compiler is a program that ...", "Osmosis refers to ...", "RAM stands for ..."
  m = s.match(/^(.{2,60}?)\s+(refers to|is defined as|are defined as|is known as|means|stands for|(?:is|are)(?=\s+(?:an?|the|one of|any)\s))\s+(.+)$/i);
  if (m) {
    const term = cleanTerm(m[1]);
    const def = cleanDefinition(m[3]);
    if (term && def) return { term, definition: def };
  }
  return null;
}

/** "Central Processing Unit (CPU)" or "CPU (Central Processing Unit)": letters must match the words' initials. */
function findAcronyms(sentenceText) {
  const out = [];
  const check = (acro, phrase) => {
    const letters = acro.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (letters.length < 2 || letters.length > 8) return false;
    const initials = wordsOf(phrase.replace(/[-,]/g, ' '))
      .filter((w) => !MINOR_WORDS_ACRO.has(w.toLowerCase()))
      .map((w) => w[0].toUpperCase())
      .join('');
    const allInitials = wordsOf(phrase.replace(/[-,]/g, ' ')).map((w) => w[0].toUpperCase()).join('');
    return initials === letters || allInitials === letters;
  };
  for (const m of sentenceText.matchAll(/((?:[A-Za-z][\w-]*,?\s+){1,7}?[A-Za-z][\w-]*)\s*\(\s*([A-Z][A-Za-z]{1,7}s?)\s*\)/g)) {
    const acro = m[2].replace(/s$/, '');
    const words = wordsOf(m[1]);
    // Try the shortest phrase ending before "(" that matches the acronym.
    for (let n = 1; n <= Math.min(words.length, 8); n++) {
      const phrase = words.slice(-n).join(' ');
      if (check(acro, phrase)) {
        out.push({ acronym: acro, expansion: phrase });
        break;
      }
    }
  }
  for (const m of sentenceText.matchAll(/\b([A-Z][A-Z0-9]{1,7})\s*\(\s*([A-Za-z][^()]{3,80}?)\s*\)/g)) {
    if (check(m[1], m[2])) out.push({ acronym: m[1], expansion: m[2] });
  }
  return out;
}
const MINOR_WORDS_ACRO = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'to', 'a', 'an', '&']);

// General verbs and fillers that make poor blanks.
const WEAK_BLANKS = new Set([
  'happen', 'happens', 'make', 'makes', 'take', 'takes', 'need', 'needed', 'include', 'includes', 'become', 'becomes',
  'called', 'known', 'give', 'gives', 'show', 'shows', 'provide', 'provides', 'allow', 'allows', 'help', 'helps',
  'contain', 'contains', 'example', 'examples', 'important', 'different', 'various', 'several', 'certain', 'usually',
  'always', 'never', 'something', 'thing', 'things', 'part', 'parts', 'type', 'types', 'kind', 'kinds', 'number',
]);

/** Picks the word or phrase to blank out in a fill-in fact card. definedTerms: terms the section defines. */
function pickClozeTarget(sentence, tf, definedTerms) {
  const text = sentence.text;
  // 1. Years, percentages, and numbers with units are the most testable facts.
  const num = text.match(/\b(1[0-9]{3}|20[0-9]{2})\b|\b\d+(?:[.,]\d+)?\s?%|\b\d+(?:[.,]\d+)?\s?(?:km|kg|cm|mm|m|g|mg|ml|l|hours?|days?|years?|bits?|bytes?|kb|mb|gb|tb|hz|khz|mhz|ghz|°c|°f)\b/i);
  if (num) return num[0].trim();
  // 2. A term that this section defines elsewhere (longest first, e.g. "linked list" before "list").
  for (const term of definedTerms) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?:s|es)?(?![\\p{L}\\p{N}])`, 'iu');
    const m = text.match(re);
    if (m) return m[0];
  }
  // 3. A capitalized name that is not the first word and is not cut out of a longer name.
  const words = wordsOf(text);
  const isCap = (k) =>
    /^["'(]?[A-Z]/.test(words[k]) && (k > 0 || !STOPWORDS.has(words[k].toLowerCase().replace(/[^a-z]/g, '')));
  for (let i = 1; i < words.length; i++) {
    if (isCap(i - 1)) continue;
    const phrase = [];
    let j = i;
    while (j < words.length && /^[A-Z][a-z]+[,.;:]?$/.test(words[j]) && !STOPWORDS.has(words[j].toLowerCase().replace(/[,.;:]$/, ''))) {
      phrase.push(words[j].replace(/[,.;:]$/, ''));
      if (/[,.;:]$/.test(words[j])) break;
      j++;
    }
    const after = words[i + phrase.length];
    const brokenName = after && phrase.length && /^[A-Z]/.test(after) && !/[,.;:]$/.test(words[i + phrase.length - 1]);
    if (phrase.length && !brokenName && phrase.join(' ').length >= 4) return phrase.join(' ');
  }
  // 4. The section's most frequent keyword in this sentence.
  let best = null;
  for (const [k, raw] of words.entries()) {
    if (k > 0 && /^["'(]?[A-Z]/.test(raw)) continue; // part of a name (handled above)
    const w = raw.replace(/^[^\w\u00C0-\u024F]+|[^\w\u00C0-\u024F-]+$/g, '');
    const lower = w.toLowerCase();
    if (w.length < 4 || STOPWORDS.has(lower) || WEAK_BLANKS.has(lower) || /ly$/.test(lower) || /^\d+$/.test(w)) continue;
    const f = tf.get(stem(lower)) || 0;
    if (!best || f > best.f || (f === best.f && w.length > best.w.length)) best = { w, f };
  }
  return best ? best.w : null;
}

function makeCloze(sentence, target) {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(target)}(?![\\p{L}\\p{N}])`, 'gu');
  if (!re.test(sentence.text)) return null;
  const front = sentence.text.replace(re, BLANK);
  const visibleWords = wordsOf(front.replaceAll(BLANK, '')).length;
  if (visibleWords < 4) return null;
  return front;
}

// ---------------------------------------------------------------- grounding check (the file-only rule)

/**
 * True when every piece of the item can be found in the section text.
 * item: { kind: 'sentence', text } or a flashcard { type, front, back }
 */
function isGrounded(item, sectionText) {
  const source = normalize(String(sectionText).split('\n').map((l) => l.replace(LEADING_MARKER_RE, '')).join(' '));
  const has = (s) => {
    const n = normalize(s);
    return n.length > 0 && source.includes(n);
  };
  if (item.kind === 'sentence') return has(item.text);
  if (item.type === 'fact') {
    if (!item.front.includes(BLANK) || !has(item.back)) return false;
    return has(item.front.split(BLANK).join(item.back));
  }
  return has(item.front) && has(item.back);
}

// ---------------------------------------------------------------- main entry

/**
 * Generates the reviewer for one section.
 * @param {{ heading?: string|null, content: string }} section
 * @returns {{ summary: string|null, keyPoints: string[], flashcards: {type,front,back}[] }}
 */
function generateForSection(section) {
  const content = String(section.content || '');
  const heading = section.heading || '';
  // The same sentence can appear twice in a handout; review it once.
  const seen = new Set();
  const sentences = splitSentences(content)
    .filter((s) => {
      const key = normalize(s.text);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((s, index) => ({ ...s, index }));
  if (!sentences.length) return { summary: null, keyPoints: [], flashcards: [] };

  const tf = scoreSentences(sentences, heading);
  const grounded = (text) => isGrounded({ kind: 'sentence', text }, content);

  // ---- Summary: the highest-scoring full sentences, in the order they appear in the file.
  const full = sentences.filter((s) => s.wordCount >= 5 && !/:$/.test(s.text));
  const pool = full.length ? full : sentences;
  const k = Math.max(LIMITS.summaryMin, Math.min(LIMITS.summaryMax, Math.round(pool.length * 0.3)));
  const summarySentences = topByScore(pool, k).filter((s) => grounded(s.text));
  const summary = summarySentences.length ? summarySentences.map((s) => withPeriod(capitalize(s.text))).join(' ') : null;

  // ---- Key points: other important sentences and bullet lines (definitions and bullets first).
  const inSummary = new Set(summarySentences.map((s) => s.index));
  let candidates = sentences.filter((s) => s.wordCount >= 3 && !/:$/.test(s.text) && !/\?["')\]]?$/.test(s.text));
  const notInSummary = candidates.filter((s) => !inSummary.has(s.index));
  if (notInSummary.length >= 3) candidates = notInSummary;
  candidates.forEach((s) => {
    s.keyScore = s.score + (s.isBullet ? 0.3 : 0) + (findDefinition(s.text) ? 0.4 : 0);
  });
  const keyPoints = [...candidates]
    .sort((a, b) => b.keyScore - a.keyScore || a.index - b.index)
    .slice(0, LIMITS.keyPointsMax)
    .sort((a, b) => a.index - b.index)
    .filter((s) => grounded(s.text))
    .map((s) => capitalize(s.text));

  // ---- Flashcards
  const cards = [];
  const seenFronts = new Set();
  const usedSentences = new Set();
  const add = (card, sentenceIndex) => {
    if (cards.length >= LIMITS.cardsMax) return false;
    const key = normalize(card.front);
    if (seenFronts.has(key) || !isGrounded(card, content)) return false;
    seenFronts.add(key);
    if (sentenceIndex != null) usedSentences.add(sentenceIndex);
    cards.push(card);
    return true;
  };

  // Definitions: front = term, back = what the file says it is.
  let defs = 0;
  for (const s of [...sentences].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (defs >= LIMITS.definitionsMax) break;
    const d = findDefinition(s.text);
    if (!d) continue;
    const def = d.definition.replace(/[.!?;:,]+$/, '');
    if (add({ type: 'definition', front: capitalize(d.term), back: withPeriod(capitalize(def)) }, s.index)) defs++;
  }

  // Terms: acronyms written out in the file. front = acronym, back = full name.
  let terms = 0;
  for (const s of sentences) {
    for (const a of findAcronyms(s.text)) {
      if (terms >= LIMITS.termsMax) break;
      if (add({ type: 'term', front: a.acronym, back: a.expansion })) terms++;
    }
  }

  // Facts: fill-in-the-blank from the most important remaining full sentences.
  const definedTerms = [...new Set(cards.flatMap((c) => (c.type === 'definition' ? [c.front] : c.type === 'term' ? [c.back, c.front] : [])))]
    .sort((a, b) => b.length - a.length);
  let facts = 0;
  for (const s of [...full].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (facts >= LIMITS.factsMax) break;
    if (usedSentences.has(s.index) || s.wordCount < 6 || s.wordCount > 40 || /\?["')\]]?$/.test(s.text)) continue;
    if (/^(it|this|that|they|these|those|he|she|its|their)\b/i.test(s.text)) continue; // needs the previous sentence
    const target = pickClozeTarget(s, tf, definedTerms);
    if (!target) continue;
    const front = makeCloze(s, target);
    if (front && add({ type: 'fact', front: withPeriod(capitalize(front)), back: target }, s.index)) facts++;
  }

  return { summary, keyPoints, flashcards: cards };
}

/** Finds a term in a list of sections. Returns [] when the term is not in the file. */
function searchSections(sections, query, { snippetsPerSection = 3, radius = 80 } = {}) {
  const q = String(query).trim().replace(/\s+/g, ' ');
  if (!q) return [];
  const body = q.split(' ').map(escapeRegExp).join('\\s+');
  const plural = /[\p{L}]$/u.test(q) ? '(?:s|es)?' : '';
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${body}${plural}(?![\\p{L}\\p{N}])`, 'giu');

  const results = [];
  for (const s of sections) {
    const text = `${s.heading ? `${s.heading}\n` : ''}${s.content}`;
    const matches = [...text.matchAll(re)];
    if (!matches.length) continue;
    const snippets = matches.slice(0, snippetsPerSection).map((m) => {
      const from = Math.max(0, m.index - radius);
      const to = Math.min(text.length, m.index + m[0].length + radius);
      return `${from > 0 ? '…' : ''}${text.slice(from, to).replace(/\s+/g, ' ').trim()}${to < text.length ? '…' : ''}`;
    });
    results.push({ section: s, matchCount: matches.length, snippets });
  }
  return results;
}

module.exports = {
  generateForSection,
  searchSections,
  isGrounded,
  // exported for tests
  splitSentences,
  findDefinition,
  findAcronyms,
  normalize,
  BLANK,
  LIMITS,
};
