const express = require('express');
const { authUser } = require('../middlewares/auth.middleware');
const adminJobController = require('../controllers/adminJob.controller');

const jobSuggestionRouter = express.Router();

/**
 * @route GET /api/agents/suggestions
 * @description List official job suggestions an admin sent to the current user.
 * @access Private
 */
jobSuggestionRouter.get('/', authUser, adminJobController.listMySuggestions);

module.exports = jobSuggestionRouter;
