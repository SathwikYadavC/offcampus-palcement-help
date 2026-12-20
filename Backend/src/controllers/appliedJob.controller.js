const { z } = require('zod');
const {
    AppliedJobError,
    markApplied,
    listApplied,
    removeApplied,
    countApplied
} = require('../services/appliedJob.service');

const markAppliedBodySchema = z.object({
    jobId: z.string().trim().min(1),
    deadlineAt: z.string().trim().min(1).optional(),
    source: z.string().trim().min(1).optional(),
    applyUrl: z.string().trim().min(1).optional(),
    notes: z.string().trim().optional()
});

function createAppliedJobController({
    markAppliedFn = markApplied,
    listAppliedFn = listApplied,
    removeAppliedFn = removeApplied,
    countAppliedFn = countApplied
} = {}) {
    async function markAppliedHandler(req, res) {
        const parsed = markAppliedBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Invalid applied job payload.',
                errors: parsed.error.issues.map((i) => i.message)
            });
        }

        try {
            const { jobId, ...opts } = parsed.data;
            const appliedJob = await markAppliedFn(req.user.id, jobId, opts);
            return res.status(200).json({
                success: true,
                appliedJob
            });
        } catch (error) {
            if (error instanceof AppliedJobError) {
                return res.status(error.statusCode).json({ success: false, message: error.message });
            }
            console.error('Failed to mark job as applied:', error.message);
            return res.status(500).json({ success: false, message: 'Could not mark job as applied.' });
        }
    }

    async function listAppliedHandler(req, res) {
        try {
            const { page, limit, sort } = req.query || {};
            const result = await listAppliedFn(req.user.id, { page, limit, sort });
            return res.status(200).json({
                success: true,
                items: result.items,
                pagination: result.pagination
            });
        } catch (error) {
            console.error('Failed to list applied jobs:', error.message);
            return res.status(500).json({ success: false, message: 'Could not load applied jobs.' });
        }
    }

    async function summaryAppliedHandler(req, res) {
        try {
            const summary = await countAppliedFn(req.user.id);
            return res.status(200).json({
                success: true,
                ...summary
            });
        } catch (error) {
            console.error('Failed to summarize applied jobs:', error.message);
            return res.status(500).json({ success: false, message: 'Could not load applied jobs summary.' });
        }
    }

    async function removeAppliedHandler(req, res) {
        try {
            const result = await removeAppliedFn(req.user.id, req.params.jobId);
            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            if (error instanceof AppliedJobError) {
                return res.status(error.statusCode).json({ success: false, message: error.message });
            }
            console.error('Failed to remove applied job:', error.message);
            return res.status(500).json({ success: false, message: 'Could not remove applied job.' });
        }
    }

    return {
        markAppliedHandler,
        listAppliedHandler,
        summaryAppliedHandler,
        removeAppliedHandler
    };
}

const defaultController = createAppliedJobController();

module.exports = {
    createAppliedJobController,
    ...defaultController
};
