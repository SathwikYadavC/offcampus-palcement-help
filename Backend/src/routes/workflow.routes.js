const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const workflowController = require('../controllers/workflow.controller');

const workflowRouter = express.Router();

workflowRouter.post('/start', authMiddleware.authUser, workflowController.startWorkflowHandler);
workflowRouter.post('/:threadId/resume', authMiddleware.authUser, workflowController.resumeWorkflowHandler);
workflowRouter.post('/:threadId/cancel', authMiddleware.authUser, workflowController.cancelWorkflowHandler);
workflowRouter.get('/', authMiddleware.authUser, workflowController.listWorkflowsHandler);
workflowRouter.get('/:threadId', authMiddleware.authUser, workflowController.getWorkflowHandler);

module.exports = workflowRouter;
