const AppliedJobModel = require('../models/appliedJob.model');
const JobListingModel = require('../models/jobListing.model');

const CLOSING_SOON_MS = 48 * 60 * 60 * 1000;

class AppliedJobError extends Error {
    constructor(message, statusCode = 400, code = 'APPLIED_JOB_ERROR') {
        super(message);
        this.name = 'AppliedJobError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

async function markApplied(
    userId,
    jobId,
    { deadlineAt, source, applyUrl, notes } = {},
    { appliedJobModel = AppliedJobModel, jobListingModel = JobListingModel } = {}
) {
    if (!userId) {
        throw new AppliedJobError('userId is required.', 400, 'MISSING_USER_ID');
    }
    if (!jobId) {
        throw new AppliedJobError('jobId is required.', 400, 'MISSING_JOB_ID');
    }

    let resolvedDeadline = deadlineAt ? new Date(deadlineAt) : undefined;
    let resolvedSource = source;
    let resolvedApplyUrl = applyUrl;

    if ((!resolvedDeadline || !resolvedSource || !resolvedApplyUrl) && jobListingModel?.findById) {
        const query = jobListingModel.findById(jobId);
        const job = query && typeof query.lean === 'function' ? await query.lean() : await query;
        if (job) {
            if (!resolvedDeadline && job.deadlineAt) {
                resolvedDeadline = new Date(job.deadlineAt);
            }
            if (!resolvedSource && job.source?.name) {
                resolvedSource = job.source.name;
            }
            if (!resolvedApplyUrl && job.applyUrl) {
                resolvedApplyUrl = job.applyUrl;
            }
        }
    }

    const setFields = {};
    if (resolvedDeadline && !Number.isNaN(resolvedDeadline.getTime())) {
        setFields.deadlineAt = resolvedDeadline;
    }
    if (resolvedSource !== undefined) {
        setFields.source = resolvedSource;
    }
    if (resolvedApplyUrl !== undefined) {
        setFields.applyUrl = resolvedApplyUrl;
    }
    if (notes !== undefined) {
        setFields.notes = notes;
    }

    const update = {
        $setOnInsert: {
            userId,
            jobId,
            appliedAt: new Date()
        }
    };
    if (Object.keys(setFields).length > 0) {
        update.$set = setFields;
    }

    const saved = await appliedJobModel.findOneAndUpdate(
        { userId, jobId },
        update,
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return saved;
}

async function listApplied(
    userId,
    { page = 1, limit = 20, sort = 'deadline_asc' } = {},
    { appliedJobModel = AppliedJobModel } = {}
) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 20));
    const skip = (safePage - 1) * safeLimit;

    const allDocs = await appliedJobModel
        .find({ userId })
        .populate('jobId')
        .lean();

    const sorted = [...allDocs].sort((a, b) => {
        if (sort === 'applied_desc') {
            return new Date(b.appliedAt || 0).getTime() - new Date(a.appliedAt || 0).getTime();
        }
        const aDeadline = a.deadlineAt ? new Date(a.deadlineAt).getTime() : Number.POSITIVE_INFINITY;
        const bDeadline = b.deadlineAt ? new Date(b.deadlineAt).getTime() : Number.POSITIVE_INFINITY;
        if (aDeadline !== bDeadline) {
            return aDeadline - bDeadline;
        }
        return new Date(b.appliedAt || 0).getTime() - new Date(a.appliedAt || 0).getTime();
    });

    const total = sorted.length;
    const items = sorted.slice(skip, skip + safeLimit);

    return {
        items,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.max(1, Math.ceil(total / safeLimit))
        }
    };
}

async function removeApplied(
    userId,
    jobId,
    { appliedJobModel = AppliedJobModel } = {}
) {
    if (!userId || !jobId) {
        throw new AppliedJobError('userId and jobId are required.', 400, 'MISSING_PARAMS');
    }

    const deleted = await appliedJobModel.findOneAndDelete({ userId, jobId });
    if (!deleted) {
        throw new AppliedJobError('Applied job not found.', 404, 'APPLIED_JOB_NOT_FOUND');
    }
    return { deleted: true, jobId: String(jobId) };
}

async function countApplied(
    userId,
    { appliedJobModel = AppliedJobModel, now = new Date() } = {}
) {
    const docs = await appliedJobModel.find({ userId }).lean();
    const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
    const soonThresholdMs = nowMs + CLOSING_SOON_MS;

    let closingSoon = 0;
    let pastDeadline = 0;

    for (const doc of docs) {
        if (!doc.deadlineAt) continue;
        const deadlineMs = new Date(doc.deadlineAt).getTime();
        if (Number.isNaN(deadlineMs)) continue;
        if (deadlineMs <= nowMs) {
            pastDeadline += 1;
        } else if (deadlineMs - nowMs < CLOSING_SOON_MS && deadlineMs <= soonThresholdMs) {
            closingSoon += 1;
        }
    }

    return {
        total: docs.length,
        closingSoon,
        pastDeadline
    };
}

module.exports = {
    AppliedJobError,
    markApplied,
    listApplied,
    removeApplied,
    countApplied
};
