require('dotenv').config();
const mongoose = require('mongoose');
const connectToDB = require('../config/database');
const JobMatchModel = require('../models/jobMatch.model');
const AppliedJobModel = require('../models/appliedJob.model');
const TailoredResumeModel = require('../models/tailoredResume.model');
const UserJobLinkModel = require('../models/userJobLink.model');
const { linkJobsToUser } = require('../services/userJobLink.service');

async function readUserJobPairs(model) {
    if (!model || typeof model.find !== 'function') return [];
    const query = model.find({}, { userId: 1, jobId: 1 });
    const docs = typeof query.lean === 'function' ? await query.lean() : await query;
    return (docs || []).filter((d) => d?.userId && d?.jobId);
}

async function backfillUserJobLinks({
    jobMatchModel = JobMatchModel,
    appliedJobModel = AppliedJobModel,
    tailoredResumeModel = TailoredResumeModel,
    userJobLinkModel = UserJobLinkModel
} = {}) {
    const [matches, applied, resumes] = await Promise.all([
        readUserJobPairs(jobMatchModel),
        readUserJobPairs(appliedJobModel),
        readUserJobPairs(tailoredResumeModel)
    ]);

    const byUser = new Map();
    for (const row of [...matches, ...applied, ...resumes]) {
        const uid = String(row.userId);
        const jid = String(row.jobId);
        if (!byUser.has(uid)) byUser.set(uid, new Set());
        byUser.get(uid).add(jid);
    }

    let totalLinked = 0;
    for (const [userId, jobIdSet] of byUser.entries()) {
        const res = await linkJobsToUser(userId, Array.from(jobIdSet), {
            source: 'backfill',
            userJobLinkModel
        });
        totalLinked += res.linked;
    }

    return {
        usersProcessed: byUser.size,
        linksEnsured: totalLinked
    };
}

if (require.main === module) {
    (async () => {
        try {
            await connectToDB();
            const summary = await backfillUserJobLinks();
            console.log('UserJobLink backfill complete:', summary);
            await mongoose.disconnect();
            process.exit(0);
        } catch (err) {
            console.error('UserJobLink backfill failed:', err);
            process.exit(1);
        }
    })();
}

module.exports = {
    backfillUserJobLinks
};
