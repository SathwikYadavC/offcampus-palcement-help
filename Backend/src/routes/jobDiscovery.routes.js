const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const jobDiscoveryController = require('../controllers/jobDiscovery.controller');

const jobDiscoveryRouter = express.Router();

/**
 * @route POST /api/agents/jobs/discover
 * @description Discover, normalize, deduplicate, and persist jobs from permitted sources.
 * @access Private
 */
jobDiscoveryRouter.post('/discover', authMiddleware.authUser, jobDiscoveryController.triggerDiscovery);

/**
 * @route GET /api/agents/jobs
 * @description List persisted job listings with optional filters and pagination.
 * @access Private
 */
jobDiscoveryRouter.get('/', authMiddleware.authUser, jobDiscoveryController.listJobs);

/**
 * @route GET /api/agents/jobs/:id
 * @description Fetch a single persisted job listing by ID.
 * @access Private
 */
jobDiscoveryRouter.get('/:id', authMiddleware.authUser, jobDiscoveryController.getJob);

module.exports = jobDiscoveryRouter;
