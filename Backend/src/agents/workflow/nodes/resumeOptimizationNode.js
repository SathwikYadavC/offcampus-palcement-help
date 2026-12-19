const { generateAndSaveTailoredResume } = require('../../../services/resumeOptimization.service');

async function resumeOptimizationNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};

    if (state.artifacts?.tailoredResumeId) {
        return {
            currentStep: 'application_preparation',
            steps: [{
                step: 'resume_optimization',
                status: 'skipped',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    }

    const generateFn = services.generateAndSaveTailoredResume || generateAndSaveTailoredResume;

    try {
        const saved = await generateFn(state.userId, state.jobId, {
            useMatch: Boolean(state.artifacts?.jobMatchId)
        });

        return {
            artifacts: { tailoredResumeId: String(saved._id || saved.id || 'tailored_1') },
            currentStep: 'application_preparation',
            steps: [{
                step: 'resume_optimization',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            error: {
                step: 'resume_optimization',
                message: err.message || 'Resume optimization failed',
                code: err.code || 'RESUME_OPTIMIZATION_ERROR'
            },
            steps: [{
                step: 'resume_optimization',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { resumeOptimizationNode };
