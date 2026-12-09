const StudyFile = require('../models/StudyFile');
const Section = require('../models/Section');
const Flashcard = require('../models/Flashcard');
const ReviewerGenerator = require('../models/ReviewerGenerator');
const { parseId } = require('./FileController');

const NOT_FOUND_IN_FILE = 'Not found in the file';
const MAX_RESULTS = 50; // sections and flashcards returned per search

async function loadOwnedFile(req, res) {
  const id = parseId(req.params.id);
  const file = id && (await StudyFile.findForUser(id, req.user.id));
  if (!file) res.status(404).json({ message: 'File not found' });
  return file || null;
}

async function buildReviewer(file) {
  const [sections, cards] = await Promise.all([Section.listByFile(file.id), Flashcard.listByFile(file.id)]);
  return {
    file: StudyFile.toPublic(file),
    sections: sections.map(Section.toReviewer),
    flashcards: cards.map(Flashcard.toPublic),
  };
}

const ReviewerController = {
  // POST /api/files/:id/generate   -> builds the summary, key points, and flashcards from the file only
  async generate(req, res, next) {
    try {
      const file = await loadOwnedFile(req, res);
      if (!file) return;
      const sections = await Section.listByFile(file.id);
      if (!sections.length) return res.status(422).json({ message: 'This file has no text to review.' });

      const results = sections.map((s) => ({
        sectionId: s.id,
        ...ReviewerGenerator.generateForSection({ heading: s.heading, content: s.content }),
      }));
      await StudyFile.saveReviewer(file.id, results);

      const updated = await StudyFile.findForUser(file.id, req.user.id);
      return res.json({ message: 'Reviewer generated from the file.', ...(await buildReviewer(updated)) });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/files/:id/reviewer
  async show(req, res, next) {
    try {
      const file = await loadOwnedFile(req, res);
      if (!file) return;
      if (file.status !== 'generated') {
        return res.status(409).json({
          message: 'The reviewer has not been generated yet, or the text was corrected after it was generated. Generate it first.',
          status: file.status,
        });
      }
      return res.json(await buildReviewer(file));
    } catch (err) {
      next(err);
    }
  },

  // GET /api/files/:id/search?q=term   -> where the term appears in the file, or "Not found in the file"
  async search(req, res, next) {
    try {
      const file = await loadOwnedFile(req, res);
      if (!file) return;
      const q = typeof req.query.q === 'string' ? req.query.q.trim().replace(/\s+/g, ' ') : '';
      if (!q || q.length > 100) {
        return res.status(400).json({ message: 'Provide a search term of 1-100 characters in ?q=' });
      }

      const sections = await Section.listByFile(file.id);
      const hits = ReviewerGenerator.searchSections(sections, q);
      if (!hits.length) {
        return res.json({ query: q, found: false, message: NOT_FOUND_IN_FILE, matches: [], flashcards: [] });
      }

      const cards = file.status === 'generated' ? await Flashcard.listByFile(file.id) : [];
      const cardHits = cards.filter((c) => ReviewerGenerator.searchSections([{ content: `${c.front}\n${c.back}` }], q).length);

      return res.json({
        query: q,
        found: true,
        totalMatches: hits.reduce((n, h) => n + h.matchCount, 0),
        sectionCount: hits.length,
        matches: hits.slice(0, MAX_RESULTS).map((h) => ({
          sectionId: h.section.id,
          heading: h.section.heading,
          pageNumber: h.section.page_number,
          matchCount: h.matchCount,
          snippets: h.snippets,
        })),
        flashcards: cardHits.slice(0, MAX_RESULTS).map(Flashcard.toPublic),
      });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = ReviewerController;
