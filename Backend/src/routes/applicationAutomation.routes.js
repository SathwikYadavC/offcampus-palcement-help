const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const automationController = require('../controllers/applicationAutomation.controller');

const applicationAutomationRouter = express.Router();

applicationAutomationRouter.post('/:jobId/prepare', authMiddleware.authUser, automationController.prepareSubmission);
applicationAutomationRouter.post('/:jobId/submit', authMiddleware.authUser, automationController.submitApproved);
applicationAutomationRouter.get('/:jobId/screenshots/:stage', authMiddleware.authUser, automationController.downloadScreenshot);
applicationAutomationRouter.get('/', authMiddleware.authUser, automationController.listSubmissions);
applicationAutomationRouter.get('/:jobId', authMiddleware.authUser, automationController.getSubmission);

module.exports = applicationAutomationRouter;
