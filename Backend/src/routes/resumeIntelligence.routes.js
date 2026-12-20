const express = require('express');
const multer = require('multer');
const authMiddleware = require('../middlewares/auth.middleware');
const upload = require('../middlewares/file.middleware');
const resumeIntelligenceController = require('../controllers/resumeIntelligence.controller');

const resumeIntelligenceRouter = express.Router();

function handleResumeUpload(req, res, next) {
    upload.single('resume')(req, res, (err) => {
        if (!err) {
            return next();
        }
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                message: 'Resume file size must be 3 MB or less.'
            });
        }
        return res.status(400).json({
            success: false,
            message: 'Invalid file upload request.'
        });
    });
}

/**
 * @route POST /api/agents/resume/analyze
 * @description Analyze an uploaded PDF resume and optional self-description into a structured candidate profile.
 * @access Private
 */
resumeIntelligenceRouter.post(
    '/analyze',
    authMiddleware.authUser,
    handleResumeUpload,
    resumeIntelligenceController.analyzeResumeController
);

/**
 * @route GET /api/agents/resume/profile
 * @description Fetch the authenticated user's structured candidate profile.
 * @access Private
 */
resumeIntelligenceRouter.get(
    '/profile',
    authMiddleware.authUser,
    resumeIntelligenceController.getCandidateProfileController
);

resumeIntelligenceRouter.patch(
    '/profile',
    authMiddleware.authUser,
    resumeIntelligenceController.updatePreferredLocationController
);

module.exports = resumeIntelligenceRouter;
