const { z } = require('zod');
const { JobListingSchema } = require('../agents/schemas/jobListing.schema');
const {
    extractJobUrls,
    classifyOfficialJobUrl,
    parseWhatsappJobPosting
} = require('../agents/adminWhatsappJob.agent');
const {
    normalizeListing,
    computeExtractionConfidence
} = require('../agents/jobDiscovery.agent');
const {
    getPrimaryTargetRole,
    getAcceptedAlternativeTitles,
    matchesTargetRole,
    matchesLocationPreference
} = require('../agents/jobFinder.agent');
const { matchJob } = require('../agents/jobMatching.agent');
const { extractJobDescriptionFromUrl } = require('./job-description.service');
const { upsertJobListings } = require('./jobListing.service');
const { linkJobsToUser } = require('./userJobLink.service');
const { runMatchingForUser } = require('./jobMatching.service');
const JobListingModel = require('../models/jobListing.model');
const CandidateProfileModel = require('../models/candidateProfile.model');
const UserModel = require('../models/user.model');
const JobSuggestionModel = require('../models/jobSuggestion.model');

const ingestInputSchema = z.object({
    rawText: z.string().trim().min(1).max(50000),
    sourceChannel: z.string().trim().max(120).optional(),
    minScore: z.number().min(0).max(100).optional().default(60),
    maxUrls: z.number().int().min(1).max(25).optional().default(10),
    generateSuggestions: z.boolean().optional().default(true)
});

const suggestionStatusSchema = z.enum(['new', 'sent', 'dismissed']);

class AdminJobError extends Error {
    constructor(message, statusCode = 500, code = 'ADMIN_JOB_ERROR') {
        super(message);
        this.name = 'AdminJobError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

function normalizeWhitespace(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalizeSkill(value) {
    return normalizeWhitespace(value).toLowerCase();
}

function dedupeSkills(values) {
    const seen = new Set();
    const result = [];
    for (const value of Array.isArray(values) ? values : []) {
        const skill = normalizeSkill(value);
        if (!skill || seen.has(skill)) continue;
        seen.add(skill);
        result.push(skill);
    }
    return result;
}

async function readQuery(query) {
    if (query && typeof query.lean === 'function') {
        return await query.lean();
    }
    return await query;
}

async function buildAdminJobListing({
    applyUrl,
    jdText,
    parsed,
    sourceChannel = '',
    rawText = ''
}, {
    normalizeListingFn = normalizeListing,
    computeExtractionConfidenceFn = computeExtractionConfidence
} = {}) {
    const sourceName = sourceChannel
        ? `whatsapp_official/${sourceChannel}`
        : 'whatsapp_official';
    const locationText = normalizeWhitespace(parsed.location)
        || (parsed.remote ? 'Remote, India' : 'India');
    const fastSkipAi = {
        interactions: {
            async create() {
                throw new Error('Skill extraction already handled by WhatsApp admin parser');
            }
        }
    };

    const rawListing = {
        externalId: normalizeWhitespace(rawText).slice(0, 120) || undefined,
        title: normalizeWhitespace(parsed.title) || 'Job Opening',
        company: normalizeWhitespace(parsed.company) || 'Company',
        description: jdText,
        location: locationText,
        applyUrl,
        url: applyUrl,
        sourceUrl: applyUrl,
        ...(parsed.employmentType ? { employmentType: parsed.employmentType } : {}),
        ...(parsed.experienceLevel ? { experienceLevel: parsed.experienceLevel } : {}),
        ...(parsed.deadlineAt ? { deadlineAt: parsed.deadlineAt } : {})
    };

    const listing = await normalizeListingFn(
        rawListing,
        { type: 'url', name: sourceName, url: applyUrl },
        { aiClient: fastSkipAi }
    );

    const remoteLocation = Boolean(parsed.remote || listing.location?.remote);
    listing.location.remote = remoteLocation;

    if (
        remoteLocation &&
        (!listing.location.city || /^remote$/i.test(listing.location.city))
    ) {
        delete listing.location.city;
    }
    if (/^india$/i.test(listing.location.city || '')) {
        delete listing.location.city;
    }
    if (!normalizeWhitespace(listing.location?.country) && /india/i.test(locationText)) {
        listing.location.country = 'India';
    }
    listing.skills = {
        required: dedupeSkills(parsed.requiredSkills),
        preferred: dedupeSkills(parsed.preferredSkills)
            .filter((skill) => !dedupeSkills(parsed.requiredSkills).includes(skill)),
        extractionSource: parsed.parseSource === 'gemini' ? 'gemini' : 'deterministic'
    };
    listing.applyUrl = applyUrl;
    listing.sourceUrl = applyUrl;
    listing.extractionConfidence = computeExtractionConfidenceFn(listing);

    const validated = JobListingSchema.safeParse(listing);
    if (!validated.success) {
        throw new AdminJobError(
            `Admin job listing failed validation: ${validated.error.issues[0]?.message || 'invalid listing'}`,
            422,
            'INVALID_ADMIN_LISTING'
        );
    }

    return validated.data;
}

/**
 * Reverse matching for admin-ingested jobs: compare one job against all
 * candidate profiles and persist high scorers as JobSuggestion records.
 */
async function suggestUsersForJob(job, options = {}, deps = {}) {
    const {
        minScore = 60,
        limit = 250,
        sourceMessage = '',
        aiClient = null
    } = options;
    const {
        candidateProfileModel = CandidateProfileModel,
        userModel = UserModel,
        jobSuggestionModel = JobSuggestionModel,
        matchJobFn = matchJob
    } = deps;

    const profilesQuery = candidateProfileModel.find({});
    const profiles = Array.isArray(profilesQuery)
        ? profilesQuery
        : await readQuery(profilesQuery);

    const suggestions = [];
    const skipped = [];
    const failed = [];
    let evaluated = 0;

    for (const profile of Array.isArray(profiles) ? profiles.slice(0, limit) : []) {
        evaluated += 1;
        const userId = profile?.user || profile?.userId;
        const targetRole = getPrimaryTargetRole(profile);
        const altTitles = getAcceptedAlternativeTitles(profile);

        if (!userId) {
            skipped.push({ userId: null, reason: 'Profile has no user id.' });
            continue;
        }
        if (!targetRole) {
            skipped.push({ userId: String(userId), reason: 'No target role configured.' });
            continue;
        }
        if (!matchesTargetRole(job, targetRole, altTitles)) {
            skipped.push({ userId: String(userId), reason: `Role does not match ${targetRole}.` });
            continue;
        }
        if (!matchesLocationPreference(job, profile)) {
            skipped.push({ userId: String(userId), reason: 'Location preference does not match.' });
            continue;
        }

        try {
            const match = await matchJobFn(
                profile,
                job,
                { preferredLocation: profile?.preferredLocation },
                aiClient
            );

            if (!match || typeof match.score !== 'number' || match.score < minScore) {
                skipped.push({
                    userId: String(userId),
                    reason: `Score below threshold${typeof match?.score === 'number' ? ` (${match.score})` : ''}.`
                });
                continue;
            }

            const saved = await jobSuggestionModel.findOneAndUpdate(
                { userId: match.userId || userId, jobId: job._id || job.id || match.jobId },
                {
                    $set: {
                        score: match.score,
                        scoreBreakdown: match.scoreBreakdown,
                        matchingSkills: match.matchingSkills,
                        missingSkills: match.missingSkills,
                        explanation: match.explanation,
                        explanationSource: match.explanationSource,
                        jobSkillsSource: match.jobSkillsSource,
                        source: 'whatsapp_official',
                        sourceMessage: normalizeWhitespace(sourceMessage).slice(0, 1000),
                        metadata: match.metadata
                    },
                    $setOnInsert: {
                        userId: match.userId || userId,
                        jobId: job._id || job.id || match.jobId,
                        status: 'new'
                    }
                },
                { upsert: true, new: true, setDefaultsOnInsert: true }
            );

            suggestions.push(saved);
        } catch (error) {
            failed.push({ userId: String(userId), reason: error.message });
        }
    }

    let userMap = new Map();
    if (suggestions.length > 0 && userModel?.find) {
        const ids = suggestions.map((s) => s.userId).filter(Boolean);
        const users = await readQuery(userModel.find({ _id: { $in: ids } }));
        userMap = new Map((users || []).map((user) => [String(user._id), user]));
    }

    const enriched = suggestions.map((suggestion) => {
        const user = userMap.get(String(suggestion.userId));
        return {
            ...(suggestion?.toObject ? suggestion.toObject() : suggestion),
            user: user
                ? {
                    id: String(user._id),
                    username: user.username,
                    email: user.email
                }
                : { id: String(suggestion.userId) }
        };
    });

    return {
        evaluated,
        eligible: suggestions.length,
        suggestions: enriched,
        skipped,
        failed
    };
}

async function ingestWhatsappMessages(input, deps = {}) {
    const parsedInput = ingestInputSchema.safeParse(input ?? {});
    if (!parsedInput.success) {
        throw new AdminJobError(
            `Invalid WhatsApp ingest payload: ${parsedInput.error.issues[0]?.message || 'invalid'}`,
            400,
            'INVALID_INGEST_PAYLOAD'
        );
    }

    const { rawText, sourceChannel, minScore, maxUrls, generateSuggestions } = parsedInput.data;
    const {
        env = process.env,
        extractJobUrlsFn = extractJobUrls,
        classifyUrlFn = classifyOfficialJobUrl,
        extractJobDescriptionFromUrlFn = extractJobDescriptionFromUrl,
        parsePostingFn = parseWhatsappJobPosting,
        buildListingFn = buildAdminJobListing,
        upsertJobListingsFn = upsertJobListings,
        jobListingModel = JobListingModel,
        suggestUsersForJobFn = suggestUsersForJob,
        aiClient = null
    } = deps;

    const urls = extractJobUrlsFn(rawText, { maxUrls });
    const results = [];

    for (const url of urls) {
        const classification = classifyUrlFn(url, { env });
        if (!classification.ok) {
            results.push({ url, status: 'rejected', reason: classification.reason });
            continue;
        }

        try {
            const jdText = await extractJobDescriptionFromUrlFn(url);
            const parsed = await parsePostingFn({
                rawText,
                applyUrl: url,
                jdText,
                aiClient,
                env
            });
            const listing = await buildListingFn({
                applyUrl: url,
                jdText,
                parsed,
                sourceChannel,
                rawText
            }, deps);

            const persistence = await upsertJobListingsFn([listing]);
            let savedJob = null;
            if (jobListingModel?.findOne) {
                const query = jobListingModel.findOne({ fingerprint: listing.fingerprint });
                savedJob = typeof query?.lean === 'function' ? await query.lean() : await query;
            }

            const job = savedJob || { ...listing, _id: listing.fingerprint };
            let suggestionResult = { evaluated: 0, eligible: 0, suggestions: [], skipped: [], failed: [] };

            if (generateSuggestions) {
                suggestionResult = await suggestUsersForJobFn(job, {
                    minScore,
                    sourceMessage: rawText,
                    aiClient
                }, deps);
            }

            results.push({
                url,
                status: 'ingested',
                domainStatus: classification.status,
                domainReason: classification.reason,
                job,
                persistence,
                suggestions: suggestionResult.suggestions,
                matching: {
                    evaluated: suggestionResult.evaluated,
                    eligible: suggestionResult.eligible,
                    skipped: suggestionResult.skipped,
                    failed: suggestionResult.failed
                }
            });
        } catch (error) {
            results.push({
                url,
                status: 'failed',
                domainStatus: classification.status,
                reason: error.message
            });
        }
    }

    const ingested = results.filter((r) => r.status === 'ingested').length;
    const rejected = results.filter((r) => r.status === 'rejected').length;
    const failed = results.filter((r) => r.status === 'failed').length;

    return {
        totalLinks: urls.length,
        ingested,
        rejected,
        failed,
        results
    };
}

async function listSuggestions(filters = {}, deps = {}) {
    const { jobSuggestionModel = JobSuggestionModel } = deps;
    const { status, minScore, page = 1, limit = 20 } = filters || {};

    const query = {};
    if (status && suggestionStatusSchema.safeParse(status).success) {
        query.status = status;
    }
    if (minScore !== undefined && minScore !== '') {
        const parsedMin = Number(minScore);
        if (!Number.isNaN(parsedMin)) query.score = { $gte: parsedMin };
    }

    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const skip = (safePage - 1) * safeLimit;

    let suggestionsQuery = jobSuggestionModel
        .find(query)
        .sort({ score: -1, createdAt: -1 })
        .skip(skip)
        .limit(safeLimit);

    if (typeof suggestionsQuery.populate === 'function') {
        suggestionsQuery = suggestionsQuery
            .populate('userId', 'username email')
            .populate('jobId', 'role.title company.name applyUrl location');
    }

    const [items, total] = await Promise.all([
        readQuery(suggestionsQuery),
        jobSuggestionModel.countDocuments(query)
    ]);

    return {
        items: items || [],
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit)
        }
    };
}

async function listUserSuggestions(userId, filters = {}, deps = {}) {
    const { jobSuggestionModel = JobSuggestionModel } = deps;
    if (!userId) {
        throw new AdminJobError('A user id is required.', 400, 'MISSING_USER_ID');
    }

    const { page = 1, limit = 20 } = filters || {};
    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const skip = (safePage - 1) * safeLimit;

    // Only suggestions explicitly marked "sent" by an admin are shown to users.
    const query = { userId, status: 'sent' };

    let suggestionsQuery = jobSuggestionModel
        .find(query)
        .sort({ score: -1, createdAt: -1 })
        .skip(skip)
        .limit(safeLimit);

    if (typeof suggestionsQuery.populate === 'function') {
        suggestionsQuery = suggestionsQuery.populate(
            'jobId',
            'role.title company.name applyUrl location employmentType experienceLevel skills'
        );
    }

    const [items, total] = await Promise.all([
        readQuery(suggestionsQuery),
        jobSuggestionModel.countDocuments(query)
    ]);

    return {
        items: items || [],
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit)
        }
    };
}

async function updateSuggestionStatus(id, status, deps = {}) {
    const parsedStatus = suggestionStatusSchema.safeParse(status);
    if (!parsedStatus.success) {
        throw new AdminJobError('Invalid suggestion status.', 400, 'INVALID_SUGGESTION_STATUS');
    }

    const {
        jobSuggestionModel = JobSuggestionModel,
        linkJobsToUserFn = linkJobsToUser,
        runMatchingForUserFn = runMatchingForUser
    } = deps;
    if (!jobSuggestionModel?.findByIdAndUpdate) {
        throw new AdminJobError('Suggestion storage is unavailable.', 500, 'SUGGESTION_STORAGE_UNAVAILABLE');
    }

    const existing = await jobSuggestionModel.findById(id);
    if (!existing) return null;

    const updated = await jobSuggestionModel.findByIdAndUpdate(
        id,
        { $set: { status: parsedStatus.data } },
        { new: true }
    );

    // Approving a suggestion makes the job visible in the user's normal Jobs
    // list (not just the Suggested Jobs page) and creates a JobMatch record.
    if (parsedStatus.data === 'sent' && existing.status !== 'sent' && updated) {
        const userId = existing.userId;
        const jobId = existing.jobId;

        if (userId && jobId) {
            await linkJobsToUserFn(userId, [jobId], { source: 'whatsapp_official' });
            try {
                await runMatchingForUserFn(userId, { jobIds: [jobId] });
            } catch (error) {
                // The job is still linked and visible; scoring can run later.
                console.error(`Could not score approved WhatsApp job for ${userId}: ${error.message}`);
            }
        }
    }

    return updated || null;
}

module.exports = {
    AdminJobError,
    ingestInputSchema,
    ingestWhatsappMessages,
    suggestUsersForJob,
    buildAdminJobListing,
    listSuggestions,
    listUserSuggestions,
    updateSuggestionStatus,
    extractJobUrls,
    classifyOfficialJobUrl
};
