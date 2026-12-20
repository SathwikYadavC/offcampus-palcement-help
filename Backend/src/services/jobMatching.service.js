const JobMatchModel = require('../models/jobMatch.model');
const CandidateProfileModel = require('../models/candidateProfile.model');
const JobListingModel = require('../models/jobListing.model');
const {
    getLinkedJobIds,
    getLinkedJobs,
    markMatchProcessed
} = require('./userJobLink.service');
const { matchJobs, JobMatchingError } = require('../agents/jobMatching.agent');

/**
 * Upserts match records by { userId, jobId }, preserving createdAt and
 * refreshing updatedAt on conflict.
 */
async function upsertMatches(userId, matches, { jobMatchModel = JobMatchModel } = {}) {
    if (!userId) {
        throw new JobMatchingError('userId is required to persist matches.', 400, 'MISSING_USER_ID');
    }
    if (!Array.isArray(matches) || matches.length === 0) {
        return [];
    }

    const saved = [];
    for (const match of matches) {
        const existing = await jobMatchModel.findOne({ userId, jobId: match.jobId });
        if (!existing) {
            const created = await jobMatchModel.create({
                ...match,
                userId
            });
            saved.push(created);
            continue;
        }

        existing.score = match.score;
        existing.scoreBreakdown = match.scoreBreakdown;
        existing.weights = match.weights;
        existing.matchingSkills = match.matchingSkills;
        existing.missingSkills = match.missingSkills;
        existing.explanation = match.explanation;
        existing.explanationSource = match.explanationSource;
        existing.jobSkillsSource = match.jobSkillsSource;
        existing.metadata = match.metadata;

        await existing.save();
        saved.push(existing);
    }

    return saved;
}

async function getMatchesForUser(
    userId,
    { minScore, limit = 20, offset = 0, sort = 'desc' } = {},
    { jobMatchModel = JobMatchModel } = {}
) {
    const query = { userId };
    if (minScore !== undefined && minScore !== '') {
        const parsedMin = Number(minScore);
        if (!Number.isNaN(parsedMin)) {
            query.score = { $gte: parsedMin };
        }
    }

    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
    const sortDir = sort === 'asc' ? 1 : -1;

    const [matches, total] = await Promise.all([
        jobMatchModel
            .find(query)
            .sort({ score: sortDir, jobId: 1 })
            .skip(safeOffset)
            .limit(safeLimit),
        jobMatchModel.countDocuments(query)
    ]);

    return {
        matches,
        pagination: {
            limit: safeLimit,
            offset: safeOffset,
            total
        }
    };
}

/**
 * Fetches a single match enforcing ownership (returns null if not owned or missing).
 */
async function getMatchById(matchId, userId, { jobMatchModel = JobMatchModel } = {}) {
    return jobMatchModel.findOne({ _id: matchId, userId });
}

async function deleteMatchesForUser(userId, { jobMatchModel = JobMatchModel } = {}) {
    return jobMatchModel.deleteMany({ userId });
}

/**
 * Orchestrates matching for a user: loads CandidateProfile and JobListings,
 * computes deterministic scores + grounded explanations, filters by minScore,
 * persists matches, and returns summary statistics.
 */
async function runMatchingForUser(
    userId,
    { jobIds, minScore, limit = 50 } = {},
    {
        candidateProfileModel = CandidateProfileModel,
        jobListingModel = JobListingModel,
        jobMatchModel = JobMatchModel,
        listJobsFn = null,
        getLinkedJobIdsFn = getLinkedJobIds,
        getLinkedJobsFn = getLinkedJobs,
        markMatchProcessedFn = markMatchProcessed,
        matchJobsFn = matchJobs,
        upsertMatchesFn = upsertMatches,
        aiClient = null
    } = {}
) {
    const profile = await candidateProfileModel.findOne({ user: userId });
    if (!profile) {
        throw new JobMatchingError(
            'No candidate profile found for user — run Resume Intelligence first',
            404,
            'PROFILE_NOT_FOUND'
        );
    }

    let jobs;
    if (Array.isArray(jobIds) && jobIds.length > 0) {
        let targetIds = jobIds;
        if (!listJobsFn && getLinkedJobIdsFn) {
            const linkedIds = await getLinkedJobIdsFn(userId);
            const linkedSet = new Set(linkedIds.map(String));
            targetIds = jobIds.filter((id) => linkedSet.has(String(id)));
        }
        jobs = targetIds.length > 0
            ? await jobListingModel.find({ _id: { $in: targetIds } })
            : [];
    } else if (listJobsFn) {
        const listed = await listJobsFn({}, { page: 1, limit });
        jobs = listed.jobs || [];
    } else {
        const listed = await getLinkedJobsFn(userId, { page: 1, limit });
        jobs = listed.jobs || [];
    }

    const preferences = { preferredLocation: profile.preferredLocation };

    const allMatches = await matchJobsFn(profile, jobs, preferences, aiClient);
    const filteredMatches = minScore !== undefined
        ? allMatches.filter((m) => m.score >= Number(minScore))
        : allMatches;

    if (filteredMatches.length > 0) {
        await upsertMatchesFn(userId, filteredMatches, { jobMatchModel });
    }
    if (!listJobsFn && markMatchProcessedFn && jobs.length > 0) {
        await markMatchProcessedFn(userId, jobs.map((j) => j._id).filter(Boolean));
    }

    const total = jobs.length;
    const matched = filteredMatches.length;
    const avgScore = matched > 0
        ? Math.round(filteredMatches.reduce((sum, m) => sum + m.score, 0) / matched)
        : 0;
    const topScore = matched > 0 ? filteredMatches[0].score : 0;

    return {
        matches: filteredMatches,
        summary: {
            total,
            matched,
            avgScore,
            topScore
        }
    };
}

module.exports = {
    upsertMatches,
    getMatchesForUser,
    getMatchById,
    deleteMatchesForUser,
    runMatchingForUser
};
