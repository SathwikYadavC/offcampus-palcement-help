const { analyzeResume } = require('../../resumeIntelligence.agent');
const { upsertCandidateProfile } = require('../../../services/candidateProfile.service');
const CandidateProfileModel = require('../../../models/candidateProfile.model');

async function executeWithRetry(fn, maxRetries) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
            return { result: await fn(), attempts: attempt };
        } catch (err) {
            lastError = err;
        }
    }
    throw lastError;
}

async function resumeIntelligenceNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};

    if (state.artifacts?.candidateProfileId) {
        return {
            currentStep: 'job_discovery',
            steps: [{
                step: 'resume_intelligence',
                status: 'skipped',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    }

    const analyzeFn = services.analyzeResume || analyzeResume;
    const upsertProfileFn = services.upsertCandidateProfile || upsertCandidateProfile;
    const profileModel = services.candidateProfileModel || CandidateProfileModel;
    const maxRetries = state.metadata?.maxRetries ?? 1;

    try {
        // Check if profile already exists in DB for this user
        if (!state.input?.resumeText && typeof profileModel.findOne === 'function') {
            const existing = await profileModel.findOne({ user: state.userId });
            if (existing) {
                return {
                    artifacts: { candidateProfileId: String(existing._id) },
                    currentStep: 'job_discovery',
                    steps: [{
                        step: 'resume_intelligence',
                        status: 'skipped',
                        startedAt,
                        finishedAt: new Date().toISOString()
                    }]
                };
            }
        }

        const { result: extracted, attempts } = await executeWithRetry(
            () => analyzeFn({
                resumeText: state.input?.resumeText || '',
                selfDescription: state.input?.selfDescription || ''
            }),
            maxRetries
        );

        const { candidateProfile } = await upsertProfileFn({
            userId: state.userId,
            extractedProfile: extracted
        });

        return {
            artifacts: { candidateProfileId: String(candidateProfile._id || candidateProfile.id || 'profile_1') },
            currentStep: 'job_discovery',
            retryCount: { resume_intelligence: attempts },
            steps: [{
                step: 'resume_intelligence',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            error: {
                step: 'resume_intelligence',
                message: err.message || 'Resume intelligence failed',
                code: err.code || 'RESUME_INTELLIGENCE_ERROR'
            },
            steps: [{
                step: 'resume_intelligence',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { resumeIntelligenceNode };
