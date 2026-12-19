const mongoose = require('mongoose');
const fs = require('node:fs');
const { z } = require('zod');
const {
    ApplicationAutomationError,
    automateApplication,
    submitApprovedApplication
} = require('../agents/applicationAutomation.agent');
const { getSubmissionScreenshot } = require('../services/applicationAutomation.service');
const ApplicationSubmissionModel = require('../models/applicationSubmission.model');

const submitBodySchema = z.object({
    approvalToken: z.string().trim().min(1)
});

function sanitizeSubmission(sub) {
    if (!sub) return sub;
    const obj = typeof sub.toObject === 'function' ? sub.toObject() : { ...sub };
    delete obj.approvalToken;
    delete obj.approvalTokenExpiresAt;
    return obj;
}

function createApplicationAutomationController({
    automateApplicationFn = automateApplication,
    submitApprovedApplicationFn = submitApprovedApplication,
    getSubmissionScreenshotFn = getSubmissionScreenshot,
    createReadStreamFn = fs.createReadStream,
    submissionModel = ApplicationSubmissionModel
} = {}) {
    async function prepareSubmission(req, res) {
        try {
            const result = await automateApplicationFn(req.user.id, req.params.jobId);
            return res.status(200).json({
                success: true,
                status: result.status,
                submission: sanitizeSubmission(result.submission),
                ...(result.approvalToken ? { approvalToken: result.approvalToken } : {}),
                filledFields: result.filledFields || [],
                unfilledFields: result.unfilledFields || []
            });
        } catch (error) {
            if (error instanceof ApplicationAutomationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message,
                    code: error.code
                });
            }
            console.error('Submission preparation failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not prepare application submission.'
            });
        }
    }

    async function submitApproved(req, res) {
        const parsed = submitBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Valid approvalToken is required.'
            });
        }

        try {
            const submission = await submitApprovedApplicationFn(
                req.user.id,
                req.params.jobId,
                parsed.data.approvalToken
            );
            return res.status(200).json({
                success: true,
                status: submission.status,
                submission: sanitizeSubmission(submission)
            });
        } catch (error) {
            if (error instanceof ApplicationAutomationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message,
                    code: error.code
                });
            }
            console.error('Approved submission failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not submit application.'
            });
        }
    }

    async function getSubmission(req, res) {
        try {
            const submission = await submissionModel
                .findOne({ userId: req.user.id, jobId: req.params.jobId })
                .sort({ attemptNumber: -1 });
            if (!submission) {
                return res.status(404).json({
                    success: false,
                    message: 'Application submission not found'
                });
            }
            return res.status(200).json({
                success: true,
                submission: sanitizeSubmission(submission)
            });
        } catch (error) {
            console.error('Failed to fetch submission:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load application submission.'
            });
        }
    }

    async function listSubmissions(req, res) {
        try {
            const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
            const skip = (page - 1) * limit;

            const matchUserId = mongoose.Types.ObjectId.isValid(req.user.id)
                ? new mongoose.Types.ObjectId(req.user.id)
                : req.user.id;

            const [items, total, grouped] = await Promise.all([
                submissionModel.find({ userId: req.user.id }).sort({ updatedAt: -1 }).skip(skip).limit(limit),
                submissionModel.countDocuments({ userId: req.user.id }),
                typeof submissionModel.aggregate === 'function'
                    ? submissionModel.aggregate([
                        { $match: { userId: matchUserId } },
                        { $group: { _id: '$status', count: { $sum: 1 } } }
                    ])
                    : Promise.resolve([])
            ]);

            const counts = {
                pending: 0,
                in_progress: 0,
                manual_action_required: 0,
                awaiting_approval: 0,
                approved: 0,
                submitting: 0,
                submitted: 0,
                failed: 0,
                aborted: 0
            };
            for (const row of grouped || []) {
                if (row?._id && Object.prototype.hasOwnProperty.call(counts, row._id)) {
                    counts[row._id] = row.count;
                }
            }

            return res.status(200).json({
                success: true,
                submissions: items.map(sanitizeSubmission),
                counts,
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit)
                }
            });
        } catch (error) {
            console.error('Failed to list submissions:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not list application submissions.'
            });
        }
    }

    async function downloadScreenshot(req, res) {
        const stage = String(req.params.stage || '');
        if (!stage || stage.includes('..') || stage.includes('/') || stage.includes('\\') || stage.includes('\0')) {
            return res.status(400).json({
                success: false,
                message: 'Invalid screenshot stage parameter.'
            });
        }

        try {
            const result = await getSubmissionScreenshotFn(req.user.id, req.params.jobId, stage);
            if (!result) {
                return res.status(404).json({
                    success: false,
                    message: 'Screenshot not found'
                });
            }
            if (result.missing) {
                return res.status(404).json({
                    success: false,
                    message: 'Screenshot file missing on server'
                });
            }

            res.set({
                'Content-Type': result.mimeType || 'image/png',
                'Content-Disposition': `inline; filename="${stage}.png"`,
                'Cache-Control': 'private, max-age=300'
            });
            const stream = result.stream || createReadStreamFn(result.absolutePath);
            return stream.pipe(res);
        } catch (error) {
            if (error.code === 'INVALID_SCREENSHOT_PATH') {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid screenshot path.'
                });
            }
            console.error('Failed to stream screenshot:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load screenshot.'
            });
        }
    }

    return {
        prepareSubmission,
        submitApproved,
        getSubmission,
        listSubmissions,
        downloadScreenshot
    };
}

const defaultController = createApplicationAutomationController();

module.exports = {
    createApplicationAutomationController,
    sanitizeSubmission,
    prepareSubmission: defaultController.prepareSubmission,
    submitApproved: defaultController.submitApproved,
    getSubmission: defaultController.getSubmission,
    listSubmissions: defaultController.listSubmissions,
    downloadScreenshot: defaultController.downloadScreenshot
};
