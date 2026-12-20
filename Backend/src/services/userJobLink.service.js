const UserJobLinkModel = require('../models/userJobLink.model');
const JobListingModel = require('../models/jobListing.model');

async function linkJobsToUser(
    userId,
    jobIds,
    { source = 'discovery', userJobLinkModel = UserJobLinkModel } = {}
) {
    if (!userId) {
        throw new Error('userId is required to link jobs.');
    }
    const ids = Array.isArray(jobIds) ? jobIds.filter(Boolean) : [];
    if (ids.length === 0) {
        return { linked: 0, links: [] };
    }

    const links = [];
    for (const jobId of ids) {
        const doc = await userJobLinkModel.findOneAndUpdate(
            { userId, jobId },
            {
                $setOnInsert: {
                    userId,
                    jobId,
                    source,
                    discoveredAt: new Date(),
                    matchProcessed: false,
                    matchProcessedAt: null
                }
            },
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        );
        if (doc) {
            links.push(doc);
        }
    }

    return {
        linked: links.length,
        links
    };
}

async function getLinkedJobIds(
    userId,
    { userJobLinkModel = UserJobLinkModel } = {}
) {
    if (!userId) {
        return [];
    }
    const query = userJobLinkModel.find({ userId });
    const docs = typeof query.lean === 'function' ? await query.lean() : await query;
    return (docs || []).map((doc) => doc.jobId).filter(Boolean);
}

async function getLinkedJobs(
    userId,
    { company, remote, experienceLevel, page = 1, limit = 20 } = {},
    { userJobLinkModel = UserJobLinkModel, jobListingModel = JobListingModel } = {}
) {
    const linkedIds = await getLinkedJobIds(userId, { userJobLinkModel });
    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));

    if (linkedIds.length === 0) {
        return {
            jobs: [],
            pagination: {
                page: safePage,
                limit: safeLimit,
                total: 0,
                totalPages: 0
            }
        };
    }

    const query = { _id: { $in: linkedIds } };
    if (company && typeof company === 'string' && company.trim()) {
        query['company.name'] = { $regex: company.trim(), $options: 'i' };
    }
    if (remote !== undefined && remote !== '') {
        query['location.remote'] = remote === true || remote === 'true';
    }
    if (experienceLevel && typeof experienceLevel === 'string' && experienceLevel.trim()) {
        query.experienceLevel = experienceLevel.trim();
    }

    const skip = (safePage - 1) * safeLimit;
    const [items, total] = await Promise.all([
        jobListingModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
        jobListingModel.countDocuments(query)
    ]);

    return {
        jobs: items,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit)
        }
    };
}

async function markMatchProcessed(
    userId,
    jobIds,
    { userJobLinkModel = UserJobLinkModel } = {}
) {
    const ids = Array.isArray(jobIds) ? jobIds.filter(Boolean) : [];
    if (!userId || ids.length === 0) {
        return { updated: 0 };
    }
    const result = await userJobLinkModel.updateMany(
        { userId, jobId: { $in: ids } },
        { $set: { matchProcessed: true, matchProcessedAt: new Date() } }
    );
    return {
        updated: result?.modifiedCount ?? result?.nModified ?? 0
    };
}

async function unlinkJobFromUser(
    userId,
    jobId,
    { userJobLinkModel = UserJobLinkModel } = {}
) {
    if (!userId || !jobId) {
        return { deleted: false };
    }
    const deleted = await userJobLinkModel.findOneAndDelete({ userId, jobId });
    return { deleted: Boolean(deleted) };
}

module.exports = {
    linkJobsToUser,
    getLinkedJobIds,
    getLinkedJobs,
    markMatchProcessed,
    unlinkJobFromUser
};
