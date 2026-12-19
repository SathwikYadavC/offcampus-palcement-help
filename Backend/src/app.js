const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(cors({
    origin: 'http://localhost:5173',
    credentials: true
}));

/* require all rotes here */
const authRouter = require('./routes/auth.routes');
const interviewRouter = require('./routes/interview.routes');
const resumeIntelligenceRouter = require('./routes/resumeIntelligence.routes');
const jobDiscoveryRouter = require('./routes/jobDiscovery.routes');
const jobMatchingRouter = require('./routes/jobMatching.routes');
const resumeOptimizationRouter = require('./routes/resumeOptimization.routes');
const applicationPreparationRouter = require('./routes/applicationPreparation.routes');
const workflowRouter = require('./routes/workflow.routes');
const applicationAutomationRouter = require('./routes/applicationAutomation.routes');

/* using all the routes here*/
app.use('/api/auth', authRouter);
app.use('/api/interview', interviewRouter);
app.use('/api/agents/resume', resumeIntelligenceRouter);
app.use('/api/agents/jobs', jobDiscoveryRouter);
app.use('/api/agents/matching', jobMatchingRouter);
app.use('/api/agents/resume-optimization', resumeOptimizationRouter);
app.use('/api/agents/application-preparation', applicationPreparationRouter);
app.use('/api/agents/workflow', workflowRouter);
app.use('/api/agents/application-automation', applicationAutomationRouter);

module.exports = app;