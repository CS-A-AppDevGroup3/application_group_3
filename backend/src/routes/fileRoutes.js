const router = require('express').Router();
const { FileController } = require('../controllers/FileController');
const ReviewerController = require('../controllers/ReviewerController');
const { authenticate } = require('../middleware/auth');
const { uploadStudyFile } = require('../middleware/upload');

router.use(authenticate);

// File management + content extraction
router.post('/', uploadStudyFile, FileController.upload);
router.get('/', FileController.list);
router.get('/:id', FileController.show);
router.delete('/:id', FileController.remove);

// Reviewer generator
router.post('/:id/generate', ReviewerController.generate);
router.get('/:id/reviewer', ReviewerController.show);
router.get('/:id/search', ReviewerController.search);

module.exports = router;
