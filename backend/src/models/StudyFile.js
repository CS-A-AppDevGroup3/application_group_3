const pool = require('../config/db');

/** Multi-row INSERT ... VALUES ?, a few hundred rows per statement. */
async function insertInChunks(conn, sql, rows, size = 200) {
  for (let i = 0; i < rows.length; i += size) {
    await conn.query(sql, [rows.slice(i, i + size)]);
  }
}

class StudyFile {
  static toPublic(row) {
    if (!row) return null;
    return {
      id: row.id,
      originalName: row.original_name,
      fileType: row.file_type,
      status: row.status,
      sectionCount: row.section_count != null ? Number(row.section_count) : undefined,
      uploadedAt: row.uploaded_at,
    };
  }

  /** Saves the file record and its extracted sections in one transaction. */
  static async createWithSections({ userId, originalName, storedName, fileType, sections }) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.execute(
        `INSERT INTO study_files (user_id, original_name, stored_path, file_type, extracted_text, status)
         VALUES (?, ?, ?, ?, ?, 'extracted')`,
        [userId, originalName, storedName, fileType, StudyFile.joinSections(sections)]
      );
      const fileId = result.insertId;
      await insertInChunks(
        conn,
        'INSERT INTO sections (file_id, position, heading, page_number, content) VALUES ?',
        sections.map((s) => [fileId, s.position, s.heading, s.pageNumber, s.content])
      );
      await conn.commit();
      return StudyFile.findForUser(fileId, userId);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  /** Full text of the file, rebuilt from its sections (kept in study_files.extracted_text). */
  static joinSections(sections) {
    return sections.map((s) => (s.heading ? `${s.heading}\n${s.content}` : s.content)).join('\n\n');
  }

  static async listByUser(userId) {
    const [rows] = await pool.execute(
      `SELECT f.*, (SELECT COUNT(*) FROM sections s WHERE s.file_id = f.id) AS section_count
         FROM study_files f
        WHERE f.user_id = ?
        ORDER BY f.uploaded_at DESC, f.id DESC`,
      [userId]
    );
    return rows;
  }

  /** Returns the file only if it belongs to the user, otherwise null. */
  static async findForUser(id, userId) {
    const [rows] = await pool.execute(
      `SELECT f.*, (SELECT COUNT(*) FROM sections s WHERE s.file_id = f.id) AS section_count
         FROM study_files f
        WHERE f.id = ? AND f.user_id = ?
        LIMIT 1`,
      [id, userId]
    );
    return rows[0] || null;
  }

  /** Deletes the file row (sections, flashcards, and questions cascade). Returns the stored file name. */
  static async deleteForUser(id, userId) {
    const file = await StudyFile.findForUser(id, userId);
    if (!file) return null;
    await pool.execute('DELETE FROM study_files WHERE id = ? AND user_id = ?', [id, userId]);
    return file.stored_path;
  }

  /**
   * Replaces the file's reviewer with newly generated content, in one transaction.
   * results: [{ sectionId, summary, keyPoints, flashcards: [{ type, front, back }] }]
   */
  static async saveReviewer(id, results) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('DELETE FROM flashcards WHERE file_id = ?', [id]);
      for (const r of results) {
        await conn.execute('UPDATE sections SET summary = ?, key_points = ? WHERE id = ? AND file_id = ?', [
          r.summary,
          JSON.stringify(r.keyPoints),
          r.sectionId,
          id,
        ]);
      }
      await insertInChunks(
        conn,
        'INSERT INTO flashcards (file_id, section_id, card_type, front, back) VALUES ?',
        results.flatMap((r) => r.flashcards.map((c) => [id, r.sectionId, c.type, c.front, c.back]))
      );
      await StudyFile.setStatus(id, 'generated', conn);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  static async setStatus(id, status, conn = pool) {
    await conn.execute('UPDATE study_files SET status = ? WHERE id = ?', [status, id]);
  }

  static async refreshExtractedText(id, conn = pool) {
    const [sections] = await conn.execute(
      'SELECT heading, content FROM sections WHERE file_id = ? ORDER BY position',
      [id]
    );
    await conn.execute('UPDATE study_files SET extracted_text = ? WHERE id = ?', [StudyFile.joinSections(sections), id]);
  }
}

module.exports = StudyFile;
