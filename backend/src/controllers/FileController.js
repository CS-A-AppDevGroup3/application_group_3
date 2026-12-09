const fs = require('fs/promises');
const StudyFile = require('../models/StudyFile');
const Section = require('../models/Section');
const TextExtractor = require('../models/TextExtractor');
const { fileTypeOf, storedFilePath } = require('../middleware/upload');

/** Positive integer id from a URL parameter, or null. */
function parseId(value) {
  return /^[1-9]\d{0,9}$/.test(String(value)) ? Number(value) : null;
}

async function removeStoredFile(storedName) {
  try {
    await fs.unlink(storedFilePath(storedName));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Could not delete stored file:', err.message);
  }
}

const FileController = {
  // POST /api/files   multipart/form-data, field "file" (PDF, DOCX, PPTX, TXT)
  async upload(req, res, next) {
    if (!req.file) return res.status(400).json({ message: 'Choose a file to upload in the "file" form field.' });
    const storedName = req.file.filename;
    try {
      const fileType = fileTypeOf(req.file.originalname);
      let sections;
      try {
        sections = await TextExtractor.extract(req.file.path, fileType);
      } catch (err) {
        await removeStoredFile(storedName);
        if (err instanceof TextExtractor.ExtractionError) {
          return res.status(422).json({ message: err.message, code: err.code });
        }
        throw err;
      }

      const file = await StudyFile.createWithSections({
        userId: req.user.id,
        originalName: req.file.originalname,
        storedName,
        fileType,
        sections,
      });
      const rows = await Section.listByFile(file.id);
      return res.status(201).json({
        message: 'File uploaded. Check the extracted text, then generate the reviewer.',
        file: StudyFile.toPublic(file),
        sections: rows.map((r) => Section.toPublic(r)),
      });
    } catch (err) {
      await removeStoredFile(storedName);
      next(err);
    }
  },

  // GET /api/files
  async list(req, res, next) {
    try {
      const rows = await StudyFile.listByUser(req.user.id);
      return res.json({ files: rows.map(StudyFile.toPublic) });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/files/:id   -> file plus its extracted sections (the preview before generating)
  async show(req, res, next) {
    try {
      const id = parseId(req.params.id);
      const file = id && (await StudyFile.findForUser(id, req.user.id));
      if (!file) return res.status(404).json({ message: 'File not found' });
      const rows = await Section.listByFile(file.id);
      return res.json({ file: StudyFile.toPublic(file), sections: rows.map((r) => Section.toPublic(r)) });
    } catch (err) {
      next(err);
    }
  },

  // DELETE /api/files/:id   -> removes the file, its sections, and everything generated from it
  async remove(req, res, next) {
    try {
      const id = parseId(req.params.id);
      const storedName = id && (await StudyFile.deleteForUser(id, req.user.id));
      if (!storedName) return res.status(404).json({ message: 'File not found' });
      await removeStoredFile(storedName);
      return res.json({ message: 'File deleted' });
    } catch (err) {
      next(err);
    }
  },

  // PUT /api/sections/:id   { content, heading? }   -> the student corrects the extracted text
  async updateSection(req, res, next) {
    try {
      const id = parseId(req.params.id);
      const section = id && (await Section.findForUser(id, req.user.id));
      if (!section) return res.status(404).json({ message: 'Section not found' });

      const { content, heading } = req.body || {};
      const errors = {};
      const text = typeof content === 'string' ? content.replace(/\r\n?/g, '\n').trim() : '';
      if (!text) errors.content = 'Content is required';
      else if (text.length > TextExtractor.MAX_SECTION_CHARS * 2)
        errors.content = `Content must be at most ${TextExtractor.MAX_SECTION_CHARS * 2} characters`;
      let newHeading = section.heading;
      if (heading !== undefined) {
        if (heading !== null && typeof heading !== 'string') errors.heading = 'Heading must be text or null';
        else if (typeof heading === 'string' && heading.trim().length > 255) errors.heading = 'Heading must be at most 255 characters';
        else newHeading = heading === null ? null : heading.trim() || null;
      }
      if (Object.keys(errors).length) return res.status(400).json({ message: 'Validation failed', errors });

      const updated = await Section.updateText(section, { heading: newHeading, content: text });
      return res.json({
        message:
          section.file_status === 'generated'
            ? 'Section saved. Generate the reviewer again so it uses the corrected text.'
            : 'Section saved.',
        section: Section.toPublic(updated),
      });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = { FileController, parseId };
