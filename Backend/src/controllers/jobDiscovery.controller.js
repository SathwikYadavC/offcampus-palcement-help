const { z } = require('zod');
const { discoverJobs, JobDiscoveryError, DEFAULT_JOB_SOURCES } = require('../agents/jobDiscovery.agent');
const { upsertJobListings, listJobs, getJobById } = require('../services/jobListing.service');

const discoveryRequestSchema = z.object({
    sources: z.array(
        z.object({
            type: z.enum(['rss', 'api', 'url']),
            url: z.string().url(),
            name: z.string().trim().min(1).optional(),
            apiKeyEnv: z.string().trim().min(1).optional()
        })
    ).min(1)
});

function createJobDiscoveryController({
    discoverJobsFn = discoverJobs,
    upsertJobListingsFn = upsertJobListings,
    listJobsFn = listJobs,
    getJobByIdFn = getJobById
} = {}) {
    async function triggerDiscovery(req, res) {
        const hasExplicitSources = Array.isArray(req.body?.sources) && req.body.sources.length > 0;
        const payload = hasExplicitSources ? req.body : { sources: DEFAULT_JOB_SOURCES };
        const parsed = discoveryRequestSchema.safeParse(payload);
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Invalid discovery sources payload.',
                errors: parsed.error.issues.map((issue) => issue.message)
            });
        }

        let discoveryResult;
        try {
            discoveryResult = await discoverJobsFn(parsed.data.sources);
        } catch (error) {
            if (error instanceof JobDiscoveryError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Job discovery failed:', error.message);
            return res.status(502).json({
                success: false,
                message: 'Job discovery failed.'
            });
        }

        try {
            const persistence = await upsertJobListingsFn(discoveryResult.listings);
            return res.status(200).json({
                success: true,
                message: 'Job discovery completed',
                listings: discoveryResult.listings,
                errors: discoveryResult.errors,
                persisted: persistence.persisted
            });
        } catch (error) {
            console.error('Failed to persist discovered job listings:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Jobs were discovered but could not be saved.'
            });
        }
    }

    async function listJobsController(req, res) {
        try {
            const { company, remote, experienceLevel, page, limit } = req.query;
            const result = await listJobsFn(
                { company, remote, experienceLevel },
                { page, limit }
            );
            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            console.error('Failed to list job listings:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load job listings.'
            });
        }
    }

    async function getJobController(req, res) {
        try {
            const job = await getJobByIdFn(req.params.id);
            if (!job) {
                return res.status(404).json({
                    success: false,
                    message: 'Job listing not found'
                });
            }
            return res.status(200).json({
                success: true,
                job
            });
        } catch (error) {
            console.error('Failed to fetch job listing:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load job listing.'
            });
        }
    }

    return {
        triggerDiscovery,
        listJobs: listJobsController,
        getJob: getJobController
    };
}

const defaultController = createJobDiscoveryController();

module.exports = {
    createJobDiscoveryController,
    triggerDiscovery: defaultController.triggerDiscovery,
    listJobs: defaultController.listJobs,
    getJob: defaultController.getJob
};
