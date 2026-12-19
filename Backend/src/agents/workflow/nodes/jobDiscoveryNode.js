const { discoverJobs } = require('../../jobDiscovery.agent');
const { upsertJobListings } = require('../../../services/jobListing.service');

async function jobDiscoveryNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};
    const jobSources = state.input?.jobSources;

    if (!Array.isArray(jobSources) || jobSources.length === 0) {
        return {
            currentStep: 'job_matching',
            steps: [{
                step: 'job_discovery',
                status: 'skipped',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    }

    const discoverFn = services.discoverJobs || discoverJobs;
    const upsertJobsFn = services.upsertJobListings || upsertJobListings;

    try {
        const { listings } = await discoverFn(jobSources);
        if (Array.isArray(listings) && listings.length > 0) {
            await upsertJobsFn(listings);
        }

        return {
            currentStep: 'job_matching',
            steps: [{
                step: 'job_discovery',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            error: {
                step: 'job_discovery',
                message: err.message || 'Job discovery failed',
                code: err.code || 'JOB_DISCOVERY_ERROR'
            },
            steps: [{
                step: 'job_discovery',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { jobDiscoveryNode };
