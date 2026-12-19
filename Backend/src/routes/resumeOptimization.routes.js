const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const resumeOptimizationController = require('../controllers/resumeOptimization.controller');

const resumeOptimizationRouter = express.Router();

/**
 * @route POST /api/agents/resume-optimization/generate
 * @description Generate a factually grounded tailored resume and PDF artifact for a target job.
 * @access Private
 */
resumeOptimizationRouter.post(
    '/generate',
    authMiddleware.authUser,
    resumeOptimizationController.generateTailoredResume
);

/**
 * @route GET /api/agents/resume-optimization
 * @description List tailored resumes for the authenticated user.
 * @access Private
 */
resumeOptimizationRouter.get(
    '/',
    authMiddleware.authUser,
    resumeOptimizationController.listTailoredResumes
);

/**
 * @route GET /api/agents/resume-optimization/:jobId/pdf
 * @description Download the generated tailored resume PDF for a job.
 * @access Private
 */
resumeOptimizationRouter.get(
    '/:jobId/pdf',
    authMiddleware.authUser,
    resumeOptimizationController.downloadTailoredResumePdf
);

/**
 * @route GET /api/agents/resume-optimization/:jobId
 * @description Fetch the tailored resume JSON for a job.
 * @access Private
 */
resumeOptimizationRouter.get(
    '/:jobId',
    authMiddleware.authUser,
    resumeOptimizationController.getTailoredResume
);

/**
 * @route DELETE /api/agents/resume-optimization/:jobId
 * @description Delete the tailored resume record and local PDF artifact for a job.
 * @access Private
 */
resumeOptimizationRouter.delete(
    '/:jobId',
    authMiddleware.authUser,
    resumeOptimizationController.deleteTailoredResume
);

module.exports = resumeOptimizationRouter;
