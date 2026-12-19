const { z } = require('zod');
const { JobMatchingError } = require('../agents/jobMatching.agent');
const {
    runMatchingForUser,
    getMatchesForUser,
    getMatchById
} = require('../services/jobMatching.service');

const runMatchingBodySchema = z.object({
    jobIds: z.array(z.string().trim().min(1)).optional(),
    minScore: z.number().min(0).max(100).optional(),
    limit: z.number().int().min(1).max(100).optional()
}).default({});

function createJobMatchingController({
    runMatchingForUserFn = runMatchingForUser,
    getMatchesForUserFn = getMatchesForUser,
    getMatchByIdFn = getMatchById
} = {}) {
    async function runMatching(req, res) {
        const parsed = runMatchingBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Invalid matching request payload.',
                errors: parsed.error.issues.map((i) => i.message)
            });
        }

        try {
            const result = await runMatchingForUserFn(req.user.id, parsed.data);
            return res.status(200).json({
                success: true,
                matches: result.matches,
                summary: result.summary
            });
        } catch (error) {
            if (error instanceof JobMatchingError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Job matching failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Job matching failed.'
            });
        }
    }

    async function listMatches(req, res) {
        try {
            const { minScore, limit, offset, sort } = req.query;
            const result = await getMatchesForUserFn(req.user.id, {
                minScore,
                limit,
                offset,
                sort
            });
            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            console.error('Failed to list matches:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load job matches.'
            });
        }
    }

    async function getMatch(req, res) {
        try {
            const match = await getMatchByIdFn(req.params.id, req.user.id);
            if (!match) {
                return res.status(404).json({
                    success: false,
                    message: 'Job match not found'
                });
            }
            return res.status(200).json({
                success: true,
                match
            });
        } catch (error) {
            console.error('Failed to fetch match:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load job match.'
            });
        }
    }

    return {
        runMatching,
        listMatches,
        getMatch
    };
}

const defaultController = createJobMatchingController();

module.exports = {
    createJobMatchingController,
    runMatching: defaultController.runMatching,
    listMatches: defaultController.listMatches,
    getMatch: defaultController.getMatch
};
