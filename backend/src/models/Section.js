const pool = require('../config/db');
const StudyFile = require('./StudyFile');

/** mysql2 parses JSON columns on MySQL but returns a string on MariaDB. */
function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

class Section {
  static toPublic(row, { withContent = true } = {}) {
    if (!row) return null;
    const out = {
      id: row.id,
      fileId: row.file_id,
      position: row.position,
      heading: row.heading,
      pageNumber: row.page_number,
    };
    if (withContent) out.content = row.content;
    return out;
  }

  static toReviewer(row) {
    return {
      ...Section.toPublic(row, { withContent: false }),
      summary: row.summary,
      keyPoints: parseJson(row.key_points, []),
    };
  }

  static async listByFile(fileId) {
    const [rows] = await pool.execute('SELECT * FROM sections WHERE file_id = ? ORDER BY position', [fileId]);
    return rows;
  }

  /** Returns the section only if its file belongs to the user, otherwise null. */
  static async findForUser(id, userId) {
    const [rows] = await pool.execute(
      `SELECT s.*, f.status AS file_status
         FROM sections s
         JOIN study_files f ON f.id = s.file_id
        WHERE s.id = ? AND f.user_id = ?
        LIMIT 1`,
      [id, userId]
    );
    return rows[0] || null;
  }

  /**
   * Saves the student's corrected text. The section's old summary, key points, and flashcards
   * were built from the old text, so they are removed and the file must be generated again.
   */
  static async updateText(section, { heading, content }) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        'UPDATE sections SET heading = ?, content = ?, summary = NULL, key_points = NULL WHERE id = ?',
        [heading, content, section.id]
      );
      await conn.execute('DELETE FROM flashcards WHERE section_id = ?', [section.id]);
      await StudyFile.refreshExtractedText(section.file_id, conn);
      if (section.file_status === 'generated') await StudyFile.setStatus(section.file_id, 'extracted', conn);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    const [rows] = await pool.execute('SELECT * FROM sections WHERE id = ?', [section.id]);
    return rows[0];
  }
}

module.exports = Section;
