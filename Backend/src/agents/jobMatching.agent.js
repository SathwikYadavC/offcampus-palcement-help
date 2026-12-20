const { z } = require('zod');
const { GEMINI_MODEL, GEMINI_FALLBACK_MODELS } = require('../services/ai.service');
const { callGeminiWithRetry } = require('../services/geminiRetry.service');
const { ALL_KNOWN_SKILLS } = require('./schemas/skillVocabulary');
const { JobMatchSchema } = require('./schemas/jobMatch.schema');

const SCORING_VERSION = '1.0.0';
const MAX_GEMINI_CONCURRENCY = 3;

const DEFAULT_WEIGHTS = {
    skills: 0.6,
    experience: 0.2,
    location: 0.1,
    preferences: 0.1
};

const EXPERIENCE_LEVELS = ['intern', 'entry', 'mid', 'senior', 'lead'];

class JobMatchingError extends Error {
    constructor(message, statusCode = 500, code = 'JOB_MATCHING_ERROR') {
        super(message);
        this.name = 'JobMatchingError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

function normalizeWhitespace(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes a skill string to lowercase collapsed whitespace and checks
 * against skillVocabulary.js canonical set.
 */
function normalizeSkill(skill) {
    const cleaned = normalizeWhitespace(skill).toLowerCase();
    if (!cleaned) return '';
    if (ALL_KNOWN_SKILLS.has(cleaned)) {
        return cleaned;
    }
    return cleaned;
}

function collectProfileSkillSet(profileSkills) {
    const raw = [
        ...(profileSkills?.technical || []),
        ...(profileSkills?.tools || []),
        ...(profileSkills?.languages || [])
    ];
    const set = new Set();
    for (const s of raw) {
        const norm = normalizeSkill(s);
        if (norm) set.add(norm);
    }
    return set;
}

function normalizeSkillArray(skills) {
    const seen = new Set();
    const result = [];
    for (const s of skills || []) {
        const norm = normalizeSkill(s);
        if (norm && !seen.has(norm)) {
            seen.add(norm);
            result.push(norm);
        }
    }
    return result;
}

/**
 * Scores skill overlap between candidate profile (technical + tools + languages)
 * and job required/preferred skills.
 */
function scoreSkills(profileSkills, jobSkills) {
    const profileSet = collectProfileSkillSet(profileSkills);
    const required = normalizeSkillArray(jobSkills?.required);
    const preferred = normalizeSkillArray(jobSkills?.preferred);

    const matchingRequired = required.filter((s) => profileSet.has(s));
    const missingRequired = required.filter((s) => !profileSet.has(s));
    const matchingPreferred = preferred.filter((s) => profileSet.has(s));
    const missingPreferred = preferred.filter((s) => !profileSet.has(s));

    const notes = [];
    let score;

    if (required.length === 0 && preferred.length === 0) {
        score = 50;
        notes.push('No skill requirements listed on job; neutral skill score applied.');
    } else if (required.length === 0) {
        score = Math.round((matchingPreferred.length / preferred.length) * 100);
        notes.push('No required skills listed; scored against preferred skills.');
    } else {
        const requiredRatio = matchingRequired.length / required.length;
        const preferredBonus = preferred.length > 0
            ? (matchingPreferred.length / preferred.length) * 25
            : 0;
        score = Math.min(100, Math.round(requiredRatio * 100 + preferredBonus));
    }

    return {
        score,
        matching: { required: matchingRequired, preferred: matchingPreferred },
        missing: { required: missingRequired, preferred: missingPreferred },
        notes
    };
}

function inferProfileExperienceLevel(profile) {
    const experience = Array.isArray(profile?.experience) ? profile.experience : [];
    if (experience.length === 0) {
        return null;
    }

    let highestIdx = -1;
    for (const item of experience) {
        const role = normalizeWhitespace(item?.role).toLowerCase();
        if (/\b(lead|principal|staff|architect)\b/.test(role)) {
            highestIdx = Math.max(highestIdx, 4);
        } else if (/\b(senior|sr\.?)\b/.test(role)) {
            highestIdx = Math.max(highestIdx, 3);
        } else if (/\b(mid|intermediate)\b/.test(role)) {
            highestIdx = Math.max(highestIdx, 2);
        } else if (/\b(intern|internship|trainee)\b/.test(role)) {
            highestIdx = Math.max(highestIdx, 0);
        } else if (role) {
            highestIdx = Math.max(highestIdx, 1);
        }
    }

    if (highestIdx >= 0) {
        return EXPERIENCE_LEVELS[highestIdx];
    }
    return experience.length >= 2 ? 'mid' : 'entry';
}

/**
 * Scores experience level compatibility (0-100).
 */
function scoreExperience(profile, job) {
    const jobLevel = job?.experienceLevel;
    if (!jobLevel || jobLevel === 'unspecified') {
        return 50;
    }

    const profileLevel = inferProfileExperienceLevel(profile);
    if (!profileLevel) {
        return 50;
    }

    const jobIdx = EXPERIENCE_LEVELS.indexOf(jobLevel);
    const profIdx = EXPERIENCE_LEVELS.indexOf(profileLevel);
    if (jobIdx === -1 || profIdx === -1) {
        return 50;
    }

    const diff = Math.abs(jobIdx - profIdx);
    if (diff === 0) return 100;
    if (diff === 1) return 60;
    return 30;
}

function parseLocationTokens(locationStr) {
    const norm = normalizeWhitespace(locationStr).toLowerCase();
    if (!norm) return { city: '', country: '' };
    const parts = norm.split(',').map((p) => p.trim()).filter(Boolean);
    return {
        city: parts[0] || '',
        country: parts.length >= 2 ? parts[parts.length - 1] : parts[0] || ''
    };
}

/**
 * Scores location & remote compatibility (0-100).
 */
function scoreLocation(profile, job, preferences) {
    const jobLoc = job?.location || {};
    const jobCity = normalizeWhitespace(jobLoc.city).toLowerCase();
    const jobCountry = normalizeWhitespace(jobLoc.country).toLowerCase();
    let score;

    if (jobLoc.remote === true) {
        score = 70;
    } else {
        const profLocStr = profile?.personalInfo?.location;

        if (!profLocStr || (!jobCity && !jobCountry)) {
            score = 50;
        } else {
            const prof = parseLocationTokens(profLocStr);
            if (jobCity && prof.city && prof.city === jobCity) {
                score = 100;
            } else if (jobCountry && prof.country && prof.country === jobCountry) {
                score = 70;
            } else {
                score = 30;
            }
        }
    }

    const preferredLocation = preferences?.preferredLocation;
    if (preferredLocation && typeof preferredLocation.remoteOnly === 'boolean') {
        if (preferredLocation.remoteOnly === true) {
            score = jobLoc.remote ? Math.min(100, score + 20) : Math.max(0, score - 20);
        }
    } else if (preferences && typeof preferences.remote === 'boolean') {
        if (preferences.remote === true) {
            score = jobLoc.remote ? Math.min(100, score + 20) : Math.max(0, score - 20);
        } else {
            score = jobLoc.remote ? Math.max(0, score - 20) : Math.min(100, score + 20);
        }
    }

    if (preferredLocation) {
        const preferredCountry = normalizeWhitespace(preferredLocation.country).toLowerCase();
        const preferredCity = normalizeWhitespace(preferredLocation.city).toLowerCase();
        if (preferredCountry) {
            if (jobCountry && preferredCountry === jobCountry) {
                score = Math.min(100, score + 15);
            } else if (jobCountry) {
                score = Math.max(0, score - 15);
            }
        }
        if (preferredCity) {
            if (jobCity && preferredCity === jobCity) {
                score = Math.min(100, score + 20);
            } else if (jobCity) {
                score = Math.max(0, score - 20);
            }
        }
    }

    return score;
}

/**
 * Scores optional user preferences. Returns { score: 0, weight: 0 } when
 * preferences are undefined or empty.
 */
function scorePreferences(profile, job, preferences) {
    if (!preferences || typeof preferences !== 'object' || Object.keys(preferences).length === 0) {
        return { score: 0, weight: 0 };
    }

    const checks = [];
    if (typeof preferences.remote === 'boolean') {
        checks.push(Boolean(job?.location?.remote) === preferences.remote ? 100 : 20);
    }
    if (preferences.employmentType && job?.employmentType) {
        checks.push(job.employmentType === preferences.employmentType ? 100 : 30);
    }
    if (preferences.location && (job?.location?.city || job?.location?.country)) {
        const prefLoc = normalizeWhitespace(preferences.location).toLowerCase();
        const jobCity = normalizeWhitespace(job?.location?.city).toLowerCase();
        const jobCountry = normalizeWhitespace(job?.location?.country).toLowerCase();
        checks.push(prefLoc === jobCity || prefLoc === jobCountry ? 100 : 40);
    }

    if (checks.length === 0) {
        return { score: 0, weight: 0 };
    }

    const avg = Math.round(checks.reduce((sum, val) => sum + val, 0) / checks.length);
    return { score: avg, weight: DEFAULT_WEIGHTS.preferences };
}

/**
 * Computes deterministic weighted compatibility score (0-100 integer).
 * Default weights: skills 0.6, experience 0.2, location 0.1, preferences 0.1.
 * When preferences weight is 0, redistributes proportionally across the
 * remaining three dimensions so weights always sum to 1.
 */
function computeScore(profile, job, preferences) {
    const skillResult = scoreSkills(profile?.skills, job?.skills);
    const experienceScore = scoreExperience(profile, job);
    const locationScore = scoreLocation(profile, job, preferences);
    const prefResult = scorePreferences(profile, job, preferences);

    let weights;
    if (prefResult.weight === 0) {
        const baseSum = DEFAULT_WEIGHTS.skills + DEFAULT_WEIGHTS.experience + DEFAULT_WEIGHTS.location;
        weights = {
            skills: Number((DEFAULT_WEIGHTS.skills / baseSum).toFixed(4)),
            experience: Number((DEFAULT_WEIGHTS.experience / baseSum).toFixed(4)),
            location: Number((DEFAULT_WEIGHTS.location / baseSum).toFixed(4)),
            preferences: 0
        };
    } else {
        weights = { ...DEFAULT_WEIGHTS };
    }

    const rawScore =
        skillResult.score * weights.skills +
        experienceScore * weights.experience +
        locationScore * weights.location +
        prefResult.score * weights.preferences;

    const score = Math.max(0, Math.min(100, Math.round(rawScore)));

    return {
        score,
        scoreBreakdown: {
            skills: skillResult.score,
            experience: experienceScore,
            location: locationScore,
            preferences: prefResult.score,
            ...(skillResult.notes.length ? { notes: skillResult.notes } : {})
        },
        weights,
        matchingSkills: skillResult.matching,
        missingSkills: skillResult.missing
    };
}

/**
 * Deterministic ranking: score descending, then jobId ascending.
 */
function rankMatches(matches) {
    return [...matches].sort((a, b) => {
        if (b.score !== a.score) {
            return b.score - a.score;
        }
        return String(a.jobId).localeCompare(String(b.jobId));
    });
}

function buildFallbackExplanation(match) {
    const matchedReq = match.matchingSkills?.required || [];
    const missingReq = match.missingSkills?.required || [];
    const totalReq = matchedReq.length + missingReq.length;

    if (totalReq === 0) {
        const matchedPref = match.matchingSkills?.preferred || [];
        return matchedPref.length > 0
            ? `Matches on ${matchedPref.length} preferred skill(s): ${matchedPref.slice(0, 4).join(', ')}.`
            : 'Evaluated on experience and location compatibility; no explicit skill requirements were listed.';
    }

    const matchedText = matchedReq.length > 0
        ? `Matches on ${matchedReq.length} of ${totalReq} required skills (${matchedReq.slice(0, 4).join(', ')})`
        : `Matches on 0 of ${totalReq} required skills`;
    const missingText = missingReq.length > 0
        ? ` Missing: ${missingReq.slice(0, 4).join(', ')}.`
        : '.';

    return `${matchedText}${missingText}`.slice(0, 400);
}

const explanationResponseSchema = z.object({
    explanation: z.string().trim().min(1).max(400)
});

function hasUngroundedSkillMention(text, allowedSkillsSet) {
    const lowerText = normalizeWhitespace(text).toLowerCase();
    for (const skill of ALL_KNOWN_SKILLS) {
        const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(?:^|[^a-z0-9_+#./-])${escaped}(?:$|[^a-z0-9_+#./-])`, 'i');
        if (regex.test(lowerText) && !allowedSkillsSet.has(skill)) {
            return true;
        }
    }
    return false;
}

/**
 * Generates a short grounded explanation via Gemini using ONLY structured match
 * facts (never job.description.raw). Falls back to deterministic template on
 * error or fabricated skill mention.
 */
async function generateExplanation(match, _profile, job, aiClient = null) {
    const client = aiClient || require('../services/ai.service').ai;

    const facts = {
        roleTitle: job?.role?.title || 'Role',
        companyName: job?.company?.name || 'Company',
        scoreBreakdown: match.scoreBreakdown,
        matchingSkills: match.matchingSkills,
        missingSkills: match.missingSkills,
        jobSkillsSource: match.jobSkillsSource
    };

    const prompt = `Write a 1-3 sentence explanation of why this job matches or does not match the candidate, using ONLY the provided facts. Do not invent skills, experience, or requirements. Do not restate the numeric score.

Facts:
${JSON.stringify(facts, null, 2)}

Return JSON with one property: "explanation" (<= 400 characters).`;

    try {
        const response = await callGeminiWithRetry(
            ({ model }) => client.interactions.create({
                model,
                input: prompt,
                response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: z.toJSONSchema(explanationResponseSchema)
                }
            }),
            { model: GEMINI_MODEL, fallbackModels: GEMINI_FALLBACK_MODELS }
        );

        if (!response || typeof response.output_text !== 'string' || !response.output_text.trim()) {
            return { explanation: buildFallbackExplanation(match), explanationSource: 'fallback' };
        }

        const parsed = explanationResponseSchema.parse(JSON.parse(response.output_text));
        const allowedSkills = new Set([
            ...(match.matchingSkills?.required || []),
            ...(match.matchingSkills?.preferred || []),
            ...(match.missingSkills?.required || []),
            ...(match.missingSkills?.preferred || [])
        ].map((s) => s.toLowerCase()));

        if (hasUngroundedSkillMention(parsed.explanation, allowedSkills)) {
            return { explanation: buildFallbackExplanation(match), explanationSource: 'fallback' };
        }

        return { explanation: parsed.explanation, explanationSource: 'gemini' };
    } catch {
        return { explanation: buildFallbackExplanation(match), explanationSource: 'fallback' };
    }
}

async function matchJob(profile, job, preferences = undefined, aiClient = null) {
    const userId = String(profile?.user || profile?.userId || '');
    const jobId = String(job?._id || job?.id || job?.fingerprint || '');

    if (!userId || !jobId) {
        throw new JobMatchingError('Valid userId and jobId are required for matching.', 400, 'INVALID_MATCH_INPUT');
    }

    const scored = computeScore(profile, job, preferences);
    const jobSkillsSource = job?.skills?.extractionSource || 'deterministic';

    const baseMatch = {
        userId,
        jobId,
        ...scored,
        jobSkillsSource,
        metadata: {
            computedAt: new Date().toISOString(),
            scoringVersion: SCORING_VERSION
        }
    };

    const { explanation, explanationSource } = await generateExplanation(baseMatch, profile, job, aiClient);
    const fullMatch = {
        ...baseMatch,
        explanation,
        explanationSource
    };

    const validated = JobMatchSchema.safeParse(fullMatch);
    if (!validated.success) {
        throw new JobMatchingError(
            `Match output failed schema validation: ${validated.error.issues[0]?.message || 'invalid'}`,
            500,
            'INVALID_MATCH_SCHEMA'
        );
    }

    return validated.data;
}

/**
 * Matches a candidate profile against an array of jobs with a concurrency cap
 * of MAX_GEMINI_CONCURRENCY (3) to avoid overwhelming the Gemini API.
 */
async function matchJobs(profile, jobs, preferences = undefined, aiClient = null, concurrency = MAX_GEMINI_CONCURRENCY) {
    if (!Array.isArray(jobs) || jobs.length === 0) {
        return [];
    }

    const cap = Math.max(1, concurrency);
    const results = new Array(jobs.length);
    let nextIndex = 0;

    async function worker() {
        while (nextIndex < jobs.length) {
            const current = nextIndex;
            nextIndex += 1;
            results[current] = await matchJob(profile, jobs[current], preferences, aiClient);
        }
    }

    const workerCount = Math.min(cap, jobs.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    return rankMatches(results);
}

module.exports = {
    JobMatchingError,
    SCORING_VERSION,
    DEFAULT_WEIGHTS,
    MAX_GEMINI_CONCURRENCY,
    normalizeSkill,
    scoreSkills,
    scoreExperience,
    scoreLocation,
    scorePreferences,
    computeScore,
    rankMatches,
    buildFallbackExplanation,
    generateExplanation,
    matchJob,
    matchJobs
};
