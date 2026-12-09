const pool = require('../config/db');

class Flashcard {
  /** row must include the section's heading and page_number (see listByFile). */
  static toPublic(row) {
    return {
      id: row.id,
      type: row.card_type,
      front: row.front,
      back: row.back,
      source: { sectionId: row.section_id, heading: row.heading, pageNumber: row.page_number },
    };
  }

  static async listByFile(fileId) {
    const [rows] = await pool.execute(
      `SELECT c.*, s.heading, s.page_number
         FROM flashcards c
         JOIN sections s ON s.id = c.section_id
        WHERE c.file_id = ?
        ORDER BY s.position, c.id`,
      [fileId]
    );
    return rows;
  }
}

module.exports = Flashcard;
