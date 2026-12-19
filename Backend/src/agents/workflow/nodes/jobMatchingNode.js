const CandidateProfileModel = require('../../../models/candidateProfile.model');
const JobListingModel = require('../../../models/jobListing.model');
const { listJobs } = require('../../../services/jobListing.service');
const { matchJobs } = require('../../jobMatching.agent');
const { upsertMatches } = require('../../../services/jobMatching.service');

async function jobMatchingNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};

    const profileModel = services.candidateProfileModel || CandidateProfileModel;
    const jobModel = services.jobListingModel || JobListingModel;
    const listJobsFn = services.listJobs || listJobs;
    const matchJobsFn = services.matchJobs || matchJobs;
    const upsertMatchesFn = services.upsertMatches || upsertMatches;

    try {
        const profile = await profileModel.findOne({ user: state.userId });
        if (!profile) {
            throw new Error('No candidate profile found for user');
        }

        let jobs = [];
        if (state.jobId && typeof jobModel.findById === 'function') {
            const single = await jobModel.findById(state.jobId);
            if (single) jobs = [single];
        } else if (Array.isArray(state.input?.jobIds) && state.input.jobIds.length > 0) {
            jobs = await jobModel.find({ _id: { $in: state.input.jobIds } });
        } else {
            const listed = await listJobsFn({}, { page: 1, limit: 50 });
            jobs = listed.jobs || [];
        }

        const matches = await matchJobsFn(profile, jobs, state.input?.preferences);
        const minScore = state.input?.minScore ?? 0;
        const qualifying = matches.filter((m) => m.score >= minScore);

        if (qualifying.length === 0) {
            return {
                currentStep: 'error',
                error: {
                    step: 'job_matching',
                    message: 'No job above threshold',
                    code: 'NO_JOB_ABOVE_THRESHOLD'
                },
                steps: [{
                    step: 'job_matching',
                    status: 'failed',
                    startedAt,
                    finishedAt: new Date().toISOString(),
                    error: 'No job above threshold'
                }]
            };
        }

        const savedMatches = await upsertMatchesFn(state.userId, qualifying);
        const targetMatch = state.jobId
            ? savedMatches.find((m) => String(m.jobId) === String(state.jobId)) || savedMatches[0]
            : savedMatches[0];

        return {
            jobId: state.jobId || String(targetMatch.jobId),
            artifacts: { jobMatchId: String(targetMatch._id || targetMatch.id || 'match_1') },
            currentStep: 'resume_optimization',
            steps: [{
                step: 'job_matching',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            error: {
                step: 'job_matching',
                message: err.message || 'Job matching failed',
                code: err.code || 'JOB_MATCHING_ERROR'
            },
            steps: [{
                step: 'job_matching',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { jobMatchingNode };
