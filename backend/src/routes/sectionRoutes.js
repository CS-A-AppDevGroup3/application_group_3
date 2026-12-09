const router = require('express').Router();
const { FileController } = require('../controllers/FileController');
const { authenticate } = require('../middleware/auth');

router.put('/:id', authenticate, FileController.updateSection);

module.exports = router;
