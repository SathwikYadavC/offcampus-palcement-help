const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const jobFinderController = require('../controllers/jobFinder.controller');

const jobFinderRouter = express.Router();

jobFinderRouter.post('/find', authMiddleware.authUser, jobFinderController.findJobs);

module.exports = jobFinderRouter;
