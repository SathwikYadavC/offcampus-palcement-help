const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const interviewController = require('../controllers/interview.controller');
const upload = require('../middlewares/file.middleware');

const interviewRouter = express.Router();

/**
 * @route POST /api/interview
 * @desc Create an interview report using a pasted job description or a public job posting link.
 * @access Private
 */
interviewRouter.post('/', authMiddleware.authUser, upload.single("resume") , interviewController.generateInterviewReportController); 

/**
 * @route GET /api/interview/report/:interviewId
 * @desc Get the interview report by interview ID.
 * @access Private
 */
interviewRouter.get('/report/:interviewId', authMiddleware.authUser, interviewController.getInterviewReportController);

/**
 * @route GET /api/interview/reports
 * @desc Get all interview reports of the logged in user.
 * @access Private
 */
interviewRouter.get('/reports', authMiddleware.authUser, interviewController.getAllInterviewReportsController);

/**
 * @route POST /api/interview/resume/pdf/:interviewReportId
 * @desc Generate and download a resume PDF for an interview report.
 * @access Private
 */
interviewRouter.post('/resume/pdf/:interviewReportId', authMiddleware.authUser, interviewController.generateResumePdfController);

module.exports = interviewRouter;