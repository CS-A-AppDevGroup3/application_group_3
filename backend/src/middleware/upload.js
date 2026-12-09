// Receives one study file (form field "file") and saves it to the uploads folder.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads'));
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 20;
const ALLOWED_TYPES = ['pdf', 'docx', 'pptx', 'txt'];

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/** File type from the extension. The extractor then checks the content really matches. */
function fileTypeOf(originalName) {
  const ext = path.extname(originalName || '').slice(1).toLowerCase();
  return ALLOWED_TYPES.includes(ext) ? ext : null;
}

/** Browsers send non-ASCII file names as UTF-8, but busboy reads them as Latin-1. */
function cleanOriginalName(name) {
  let n = String(name || '');
  const asUtf8 = Buffer.from(n, 'latin1').toString('utf8');
  if (!asUtf8.includes('\uFFFD') && /[^\x00-\x7F]/.test(n)) n = asUtf8;
  n = path.basename(n.replace(/\\/g, '/')).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return n.slice(0, 255) || 'file';
}

/** Absolute path of a stored file. Only the base name is used, so a stored value can never leave UPLOAD_DIR. */
function storedFilePath(storedName) {
  return path.join(UPLOAD_DIR, path.basename(storedName));
}

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    // Random name: the student's file name is never used as a path.
    cb(null, `${crypto.randomUUID()}.${fileTypeOf(file.originalname)}`); // originalname was cleaned in fileFilter
  },
});

const multerUpload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => {
    file.originalname = cleanOriginalName(file.originalname);
    if (!fileTypeOf(file.originalname)) {
      const err = new Error('Only PDF, DOCX, PPTX, and TXT files are supported.');
      err.code = 'UNSUPPORTED_TYPE';
      return cb(err);
    }
    cb(null, true);
  },
}).single('file');

/** Express middleware: runs multer and turns its errors into JSON responses. */
function uploadStudyFile(req, res, next) {
  multerUpload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: `The file is larger than ${MAX_UPLOAD_MB} MB.` });
    }
    if (err.code === 'UNSUPPORTED_TYPE') return res.status(415).json({ message: err.message });
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: 'Send exactly one file in the "file" form field.' });
    }
    next(err);
  });
}

module.exports = { uploadStudyFile, fileTypeOf, storedFilePath, UPLOAD_DIR, MAX_UPLOAD_MB, ALLOWED_TYPES };
