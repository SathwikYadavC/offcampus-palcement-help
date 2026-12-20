const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const appliedJobController = require('../controllers/appliedJob.controller');

const appliedJobRouter = express.Router();

appliedJobRouter.post('/', authMiddleware.authUser, appliedJobController.markAppliedHandler);
appliedJobRouter.get('/summary', authMiddleware.authUser, appliedJobController.summaryAppliedHandler);
appliedJobRouter.get('/', authMiddleware.authUser, appliedJobController.listAppliedHandler);
appliedJobRouter.delete('/:jobId', authMiddleware.authUser, appliedJobController.removeAppliedHandler);

module.exports = appliedJobRouter;
