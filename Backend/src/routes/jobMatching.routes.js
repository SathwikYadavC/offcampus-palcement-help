const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const jobMatchingController = require('../controllers/jobMatching.controller');

const jobMatchingRouter = express.Router();

/**
 * @route POST /api/agents/matching/run
 * @description Run deterministic job matching + grounded LLM explanation for the authenticated user.
 * @access Private
 */
jobMatchingRouter.post('/run', authMiddleware.authUser, jobMatchingController.runMatching);

/**
 * @route GET /api/agents/matching
 * @description List paginated job matches for the authenticated user.
 * @access Private
 */
jobMatchingRouter.get('/', authMiddleware.authUser, jobMatchingController.listMatches);

/**
 * @route GET /api/agents/matching/:id
 * @description Get a single job match by ID (ownership enforced).
 * @access Private
 */
jobMatchingRouter.get('/:id', authMiddleware.authUser, jobMatchingController.getMatch);

module.exports = jobMatchingRouter;
