const CandidateProfileModel = require('../models/candidateProfile.model');
const {
    discoverJobsForProfile,
    getPrimaryTargetRole,
    getAcceptedAlternativeTitles,
    matchesTargetRole,
    matchesLocationPreference
} = require('../agents/jobFinder.agent');
const { upsertJobListings } = require('../services/jobListing.service');
const { linkJobsToUser } = require('../services/userJobLink.service');
const { runMatchingForUser } = require('../services/jobMatching.service');
const JobListingModel = require('../models/jobListing.model');

async function findStoredAdminJobsForProfile(profile, { jobListingModel = JobListingModel } = {}) {
    const targetRole = getPrimaryTargetRole(profile);
    if (!targetRole || !jobListingModel?.find) return [];

    let query = jobListingModel.find({ 'source.name': { $regex: '^whatsapp_official' } });
    if (Array.isArray(query)) {
        query = Promise.resolve(query);
    } else {
        if (typeof query.sort === 'function') query = query.sort({ createdAt: -1 });
        if (typeof query.limit === 'function') query = query.limit(200);
    }

    const jobs = typeof query?.lean === 'function' ? await query.lean() : await query;
    if (!Array.isArray(jobs)) return [];

    const altTitles = getAcceptedAlternativeTitles(profile);
    const seen = new Set();
    return jobs.filter((job) => {
        const key = String(job?.fingerprint || job?._id || job?.id || job?.applyUrl || '');
        if (!key || seen.has(key)) return false;
        if (!matchesTargetRole(job, targetRole, altTitles)) return false;
        if (!matchesLocationPreference(job, profile)) return false;
        seen.add(key);
        return true;
    });
}

function createJobFinderController({
    candidateProfileModel = CandidateProfileModel,
    jobListingModel = JobListingModel,
    discoverJobsForProfileFn = discoverJobsForProfile,
    findJobLinksFn = null,
    findStoredJobsFn = findStoredAdminJobsForProfile,
    upsertJobListingsFn = upsertJobListings,
    linkJobsToUserFn = linkJobsToUser,
    runMatchingForUserFn = runMatchingForUser
} = {}) {
    async function findJobs(req, res) {
        try {
            const query = candidateProfileModel.findOne({ user: req.user.id });
            const profile = query && typeof query.lean === 'function' ? await query.lean() : await query;

            if (!profile) {
                return res.status(404).json({
                    success: false,
                    message: 'Candidate profile not found. Please upload your resume first.'
                });
            }

            if (findJobLinksFn) {
                const result = await findJobLinksFn(profile);
                return res.status(200).json({
                    success: true,
                    jobs: result.jobs || [],
                    query: result.query
                });
            }

            const result = await discoverJobsForProfileFn(profile);

            // Admin-pasted WhatsApp jobs are already in the database. Include
            // them when a user asks for jobs so they do not depend on external
            // job boards being available.
            let storedJobs = [];
            try {
                storedJobs = (await findStoredJobsFn(profile, { jobListingModel })) || [];
            } catch (storedErr) {
                console.error('Could not load admin-ingested jobs:', storedErr.message);
            }

            if (result?.targetRoleMissing && storedJobs.length === 0) {
                return res.status(400).json({
                    success: false,
                    code: 'TARGET_ROLE_MISSING',
                    message: 'Please configure your Expected Job Role in your Target Job Profile before finding jobs.',
                    jobs: []
                });
            }
            const diagnostics = result.diagnostics || {
                queryCount: 1,
                sourcesAttempted: [],
                successfulSources: [],
                failedSources: [],
                sourceErrors: [],
                rawCount: 0,
                validCount: 0,
                duplicatesRemoved: 0
            };

            if (diagnostics.successfulSources.length === 0 && diagnostics.failedSources.length > 0 && storedJobs.length === 0) {
                console.error('Job finder failed across all sources:', {
                    userId: String(req.user.id),
                    ...diagnostics
                });
                return res.status(502).json({
                    success: false,
                    message: 'All configured job sources failed to respond. Please try again shortly.',
                    diagnostics
                });
            }

            const listings = Array.isArray(result.listings) ? result.listings : [];
            let persistedJobs = [];
            let persistedCount = 0;
            let linksCreated = 0;
            let matchedCount = 0;

            if (listings.length > 0) {
                const persistence = await upsertJobListingsFn(listings);
                persistedCount = persistence?.persisted ?? 0;

                const fingerprints = listings.map((l) => l.fingerprint).filter(Boolean);
                if (fingerprints.length > 0 && jobListingModel?.find) {
                    const q = jobListingModel.find({ fingerprint: { $in: fingerprints } });
                    persistedJobs = typeof q.lean === 'function' ? await q.lean() : await q;
                }

                const jobIds = persistedJobs.map((j) => j?._id).filter(Boolean);
                if (jobIds.length > 0 && linkJobsToUserFn) {
                    const linkRes = await linkJobsToUserFn(req.user.id, jobIds, { source: 'ai_finder' });
                    linksCreated = linkRes?.linked ?? jobIds.length;
                }
            }

            const storedJobIds = storedJobs.map((j) => j?._id || j?.id).filter(Boolean);
            if (storedJobIds.length > 0 && linkJobsToUserFn) {
                const linkRes = await linkJobsToUserFn(req.user.id, storedJobIds, { source: 'whatsapp_official' });
                linksCreated += linkRes?.linked ?? storedJobIds.length;
            }

            const allJobIds = Array.from(new Set([
                ...persistedJobs.map((j) => j?._id).filter(Boolean).map(String),
                ...storedJobIds.map(String)
            ]));
            if (allJobIds.length > 0 && runMatchingForUserFn) {
                try {
                    const matchRes = await runMatchingForUserFn(req.user.id, { jobIds: allJobIds, minScore: 0 });
                    matchedCount = matchRes?.summary?.matched ?? matchRes?.matches?.length ?? 0;
                } catch (matchErr) {
                    console.error('Matching after job discovery failed:', matchErr.message);
                }
            }

            const finalJobMap = new Map();
            for (const job of [...persistedJobs, ...storedJobs, ...(persistedJobs.length || storedJobs.length ? [] : listings)]) {
                const key = String(job?.fingerprint || job?._id || job?.id || job?.applyUrl || '');
                if (!key || !finalJobMap.has(key)) finalJobMap.set(key || Math.random(), job);
            }
            const finalJobs = Array.from(finalJobMap.values());
            console.info('Job finder completed:', {
                userId: String(req.user.id),
                queryCount: diagnostics.queryCount,
                sourcesAttempted: diagnostics.sourcesAttempted,
                successfulSources: diagnostics.successfulSources,
                failedSources: diagnostics.failedSources,
                rawCount: diagnostics.rawCount,
                validCount: diagnostics.validCount,
                duplicatesRemoved: diagnostics.duplicatesRemoved,
                persistedCount,
                storedCount: storedJobs.length,
                linksCreated,
                returnedCount: finalJobs.length
            });

            return res.status(200).json({
                success: true,
                targetRole: getPrimaryTargetRole(profile),
                jobs: finalJobs,
                persisted: persistedCount,
                stored: storedJobs.length,
                linked: linksCreated,
                matched: matchedCount,
                query: result.query,
                diagnostics
            });
        } catch (error) {
            console.error('AI job finder failed:', error.message);
            return res.status(502).json({
                success: false,
                message: 'Could not find job links for your profile right now.'
            });
        }
    }

    return {
        findJobs
    };
}

const defaultController = createJobFinderController();

module.exports = {
    createJobFinderController,
    findStoredAdminJobsForProfile,
    ...defaultController
};
