const { z } = require('zod');
const { GEMINI_MODEL, GEMINI_FALLBACK_MODELS } = require('../services/ai.service');
const { callGeminiWithRetry } = require('../services/geminiRetry.service');
const { discoverJobs, normalizeListing } = require('./jobDiscovery.agent');
const { createIndiaProviderAdapters } = require('./providers/indiaJobProviders');

const JobFinderLinkSchema = z.object({
    title: z.string().trim().min(1),
    company: z.string().trim().min(1),
    location: z.string().trim().optional().default('India'),
    url: z.string().url(),
    source: z.string().trim().optional().default('Indian job board')
});

const JobFinderResponseSchema = z.object({
    jobs: z.array(JobFinderLinkSchema).default([])
});

const EXCLUSION_ROLE_KEYWORDS = [
    'trainer',
    'instructor',
    'tutor',
    'teacher',
    'lecturer',
    'professor',
    'faculty',
    'coach',
    'bootcamp',
    'curriculum',
    'marketing',
    'sales',
    'recruiter',
    'human resources',
    'hr executive',
    'accountant',
    'accounting',
    'bookkeeper',
    'content writer',
    'copywriter',
    'customer support'
];

const SENIORITY_TOKENS = new Set([
    'junior', 'jr', 'senior', 'sr', 'lead', 'staff', 'principal',
    'associate', 'intern', 'internship', 'trainee', 'entry', 'level',
    'mid', 'head', 'chief', 'ii', 'iii', 'iv', 'i', 'graduate', 'fresher'
]);

const ROLE_SYNONYMS = {
    developer: 'engineer',
    dev: 'engineer',
    programmer: 'engineer',
    coder: 'engineer',
    software: ''
};

function normalizeRoleText(value) {
    return String(value ?? '')
        .toLowerCase()
        .replace(/[\u2010-\u2015/_-]+/g, ' ')
        .replace(/[^a-z0-9\s+#.]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function getCoreRoleTokens(roleText) {
    const normalized = normalizeRoleText(roleText);
    if (!normalized) return [];
    const tokens = normalized
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t && !SENIORITY_TOKENS.has(t));
    const canonical = tokens
        .map((t) => (Object.prototype.hasOwnProperty.call(ROLE_SYNONYMS, t) ? ROLE_SYNONYMS[t] : t))
        .filter(Boolean);
    return Array.from(new Set(canonical));
}

function getPrimaryTargetRole(profile) {
    const targets = Array.isArray(profile?.targetJobProfiles) ? profile.targetJobProfiles : [];
    const explicit = targets.find((t) => t?.targetTitle && String(t.targetTitle).trim().length > 0);
    return explicit ? String(explicit.targetTitle).trim() : null;
}

function getAcceptedAlternativeTitles(profile) {
    const targets = Array.isArray(profile?.targetJobProfiles) ? profile.targetJobProfiles : [];
    const alts = new Set();
    for (const t of targets) {
        if (t?.targetTitle && String(t.targetTitle).trim()) {
            alts.add(String(t.targetTitle).trim());
        }
        for (const alt of Array.isArray(t?.alternativeTitles) ? t.alternativeTitles : []) {
            if (alt && String(alt).trim()) {
                alts.add(String(alt).trim());
            }
        }
    }
    const primary = getPrimaryTargetRole(profile);
    if (primary) alts.delete(primary);
    return Array.from(alts);
}

function isExcludedByKeyword(titleNorm, targetNorm) {
    for (const kw of EXCLUSION_ROLE_KEYWORDS) {
        if (titleNorm.includes(kw) && !targetNorm.includes(kw)) {
            return true;
        }
    }
    return false;
}

function matchesSingleTargetTitle(listing, singleTarget) {
    const targetNorm = normalizeRoleText(singleTarget);
    if (!targetNorm) return false;

    const titleRaw = String(listing?.role?.title || '');
    const titleNorm = normalizeRoleText(titleRaw);
    if (!titleNorm) return false;

    if (isExcludedByKeyword(titleNorm, targetNorm)) {
        return false;
    }

    const descNorm = normalizeRoleText(listing?.description?.raw || '');

    // Special strict rule for Full Stack targets
    const isFullStackTarget = /\bfull\s*stack\b/.test(targetNorm) || targetNorm.includes('fullstack');
    if (isFullStackTarget) {
        if (/\bfull\s*stack\b/.test(titleNorm) || titleNorm.includes('fullstack')) {
            return true;
        }
        // Reject explicitly different single-specialty role titles
        const conflictingSpecialty = /\b(back\s*end|backend|front\s*end|frontend|data analyst|business analyst|qa|devops|mobile|android|ios|designer|product manager|project manager|data scientist|machine learning)\b/;
        if (conflictingSpecialty.test(titleNorm)) {
            return false;
        }
        // Accept generic software/web engineer titles ONLY if description explicitly establishes full-stack role
        const isGenericEngTitle = /\b(software|web)\s+(engineer|developer)\b/.test(titleNorm);
        if (isGenericEngTitle && /\bfull\s*stack\s+(developer|engineer|development|role|position|web)\b/.test(descNorm)) {
            return true;
        }
        return false;
    }

    // Strict matching for all other target roles (Frontend, Backend, Data Analyst, etc.)
    if (titleNorm.includes(targetNorm)) {
        return true;
    }

    const targetTokens = getCoreRoleTokens(singleTarget);
    const titleTokens = new Set(getCoreRoleTokens(titleNorm));
    if (targetTokens.length === 0) return false;

    // Every core token of the target role must be present in the job title
    return targetTokens.every((tok) => titleTokens.has(tok));
}

const INDIA_LOCATION_KEYWORDS = [
    'india', 'bengaluru', 'bangalore', 'hyderabad', 'pune', 'mumbai', 'delhi',
    'new delhi', 'ncr', 'noida', 'gurugram', 'gurgaon', 'chennai', 'kolkata',
    'ahmedabad', 'jaipur', 'kochi', 'cochin', 'trivandrum', 'thiruvananthapuram',
    'indore', 'chandigarh', 'coimbatore', 'nagpur', 'visakhapatnam', 'vizag',
    'surat', 'lucknow', 'bhopal', 'mysuru', 'mysore', 'karnataka', 'maharashtra',
    'telangana', 'tamil nadu', 'uttar pradesh', 'gujarat', 'kerala', 'west bengal',
    'haryana', 'apac'
];

const WORLDWIDE_KEYWORDS = /\b(worldwide|anywhere|global|anywhere in the world|work from anywhere|international)\b/i;

const FOREIGN_REGION_REGEX = /\b(canada|mexico|brazil|brasil|sao paulo|usa|united states|u\.s\.a?\.?|us only|north america|south america|latin america|latam|americas|europe|european union|eu only|emea|uk|united kingdom|london|germany|berlin|munich|hamburg|frankfurt|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|poland|warsaw|krakow|italy|milan|rome|ireland|dublin|sweden|stockholm|switzerland|zurich|austria|vienna|belgium|denmark|norway|finland|australia|sydney|melbourne|new zealand|japan|tokyo|china|beijing|shanghai|singapore|argentina|colombia|chile|peru|remoto|ukraine|romania|czech|hungary|greece|turkey|israel|philippines|vietnam|indonesia|malaysia|south korea|seoul|taiwan|hong kong|south africa|egypt|nigeria|kenya|uae|dubai|saudi arabia)\b/i;

function getPreferredLocationPrefs(profile) {
    const preferred = profile?.preferredLocation || {};
    const target = Array.isArray(profile?.targetJobProfiles) ? profile.targetJobProfiles[0] : null;
    const country = preferred.country ? String(preferred.country).trim() : '';
    const city = preferred.city ? String(preferred.city).trim() : '';
    const remoteOnly = Boolean(preferred.remoteOnly || target?.workMode === 'remote');
    return { country, city, remoteOnly };
}

function evaluateLocationEligibility(listing, profile) {
    const { country, city, remoteOnly } = getPreferredLocationPrefs(profile);
    const locObj = listing?.location || {};
    const rawLoc = [locObj.city, locObj.region, locObj.country].filter(Boolean).join(', ');
    const rawTitle = String(listing?.role?.title || '');
    const combinedGeo = `${rawLoc} ${rawTitle}`.toLowerCase();
    const isRemote = Boolean(locObj.remote) || /\b(remote|remoto)\b/i.test(combinedGeo);
    const isHybrid = /\bhybrid\b/i.test(combinedGeo);

    if (remoteOnly && (!isRemote || isHybrid)) {
        return {
            eligible: false,
            status: 'rejected_remote_only',
            reason: isHybrid ? 'Hybrid role excluded by remote-only preference.' : 'Non-remote role excluded by remote-only preference.'
        };
    }

    const prefCountryNorm = normalizeRoleText(country);
    const prefCityNorm = normalizeRoleText(city);

    // No preferred country configured: accept remote if remoteOnly, else do not block
    if (!prefCountryNorm && !prefCityNorm) {
        return {
            eligible: true,
            status: isRemote ? 'eligible_worldwide' : 'eligible_local',
            reason: 'No country restriction configured.'
        };
    }

    // Check explicit target country/city match
    const isIndiaPref = prefCountryNorm === 'india';
    const matchesIndia = INDIA_LOCATION_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(combinedGeo));
    const matchesPrefCountry = prefCountryNorm
        ? (isIndiaPref ? matchesIndia : new RegExp(`\\b${prefCountryNorm}\\b`, 'i').test(combinedGeo))
        : false;
    const matchesPrefCity = prefCityNorm
        ? new RegExp(`\\b${prefCityNorm}\\b`, 'i').test(combinedGeo)
        : false;

    const isWorldwide = WORLDWIDE_KEYWORDS.test(rawLoc) || WORLDWIDE_KEYWORDS.test(rawTitle);
    const hasForeignRestriction = FOREIGN_REGION_REGEX.test(combinedGeo);

    if (matchesPrefCountry || matchesPrefCity) {
        return {
            eligible: true,
            status: 'eligible_local',
            reason: `Matches preferred location (${country || city}).`
        };
    }

    // Reject if restricted to a foreign country/region (even if title or listing says "Remote")
    if (hasForeignRestriction) {
        return {
            eligible: false,
            status: 'rejected_location',
            reason: `Location restricted outside ${country || city}.`
        };
    }

    // Accept ONLY genuinely worldwide / anywhere remote jobs
    if (isWorldwide && isRemote) {
        return {
            eligible: true,
            status: 'eligible_worldwide',
            reason: 'Worldwide remote role eligible for applicant location.'
        };
    }

    // Bare "Remote" or missing location data is unknown — do not assume worldwide eligibility
    return {
        eligible: false,
        status: 'unknown',
        reason: 'Location eligibility could not be confirmed for preferred country.'
    };
}

function matchesLocationPreference(listing, profile) {
    return evaluateLocationEligibility(listing, profile).eligible;
}

function matchesTargetRole(listing, targetRole, alternativeTitles = []) {
    if (!targetRole || !String(targetRole).trim()) {
        return false;
    }
    const candidates = [targetRole, ...(Array.isArray(alternativeTitles) ? alternativeTitles : [])]
        .filter((t) => t && String(t).trim().length > 0);
    return candidates.some((t) => matchesSingleTargetTitle(listing, t));
}

function deriveProfileQuery(profile) {
    const target = Array.isArray(profile?.targetJobProfiles) ? profile.targetJobProfiles[0] : null;
    const role = getPrimaryTargetRole(profile);

    const targetSkills = Array.isArray(target?.requiredSkills) && target.requiredSkills.length > 0
        ? target.requiredSkills
        : (Array.isArray(target?.preferredTechnologies) ? target.preferredTechnologies : []);
    const profileSkills = [
        ...(Array.isArray(profile?.skills?.technical) ? profile.skills.technical : []),
        ...(Array.isArray(profile?.skills?.languages) ? profile.skills.languages : []),
        ...(Array.isArray(profile?.skills?.frameworks) ? profile.skills.frameworks : []),
        ...(Array.isArray(profile?.skills?.databases) ? profile.skills.databases : [])
    ];
    const skills = (targetSkills.length > 0 ? targetSkills : profileSkills)
        .slice(0, 5)
        .map((s) => String(s).trim())
        .filter(Boolean);

    const preferred = profile?.preferredLocation || {};
    const locationParts = [preferred.city, preferred.country].filter(Boolean);
    const targetLocs = Array.isArray(target?.preferredLocations) ? target.preferredLocations.filter(Boolean) : [];
    const location = locationParts.length > 0
        ? locationParts.join(', ')
        : (targetLocs.length > 0 ? targetLocs.join(', ') : (preferred.remoteOnly ? 'Remote (India)' : 'India'));

    return { role, skills, location, remoteOnly: Boolean(preferred.remoteOnly || target?.workMode === 'remote') };
}

function buildSearchPlan(profile) {
    const { role, skills, location, remoteOnly } = deriveProfileQuery(profile);
    const alternativeTitles = getAcceptedAlternativeTitles(profile);

    if (!role) {
        return {
            role: null,
            alternativeTitles: [],
            skills,
            location,
            remoteOnly,
            queries: [],
            titleKeywords: [],
            skillKeywords: []
        };
    }

    const titles = Array.from(new Set([role, ...alternativeTitles]));

    const verifiedSkills = new Set(skills.map((s) => s.toLowerCase()));
    const skillGroups = profile?.skills || {};
    for (const cat of ['technical', 'languages', 'frameworks', 'libraries', 'databases', 'cloudPlatforms']) {
        for (const s of Array.isArray(skillGroups[cat]) ? skillGroups[cat] : []) {
            if (s && String(s).trim()) verifiedSkills.add(String(s).trim().toLowerCase());
        }
    }

    const queries = Array.from(new Set([
        role,
        `Junior ${role}`,
        role.replace(/\bDeveloper\b/i, 'Engineer'),
        ...titles
    ].filter((q) => q && q.trim().length > 0)));

    const titleKeywords = titles
        .flatMap((t) => getCoreRoleTokens(t))
        .filter((w) => w.length > 2);

    return {
        role,
        alternativeTitles,
        skills,
        location,
        remoteOnly,
        queries,
        titleKeywords: Array.from(new Set(titleKeywords)),
        skillKeywords: Array.from(verifiedSkills)
    };
}

function scoreListingRelevance(listing, plan) {
    if (!plan?.role || !matchesTargetRole(listing, plan.role, plan.alternativeTitles)) {
        return 0;
    }

    const title = normalizeRoleText(listing?.role?.title || '');
    const desc = normalizeRoleText(listing?.description?.raw || '');
    const loc = [listing?.location?.city, listing?.location?.region, listing?.location?.country]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

    let score = 10; // Base score for strictly matching target role
    const primaryNorm = normalizeRoleText(plan.role);
    if (title.includes(primaryNorm)) {
        score += 10;
    }
    for (const sk of plan.skillKeywords) {
        if (title.includes(sk)) score += 3;
        else if (desc.includes(sk)) score += 2;
    }
    if (plan.location) {
        const locTokens = plan.location.toLowerCase().split(/[,\s]+/).filter((w) => w.length > 2);
        for (const tok of locTokens) {
            if (loc.includes(tok)) score += 2;
        }
    }
    return score;
}

function stripJsonCodeFence(text) {
    const trimmed = String(text ?? '').trim();
    const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    return match ? match[1].trim() : trimmed;
}

async function findJobLinksForProfile(profile, { aiClient = null } = {}) {
    const client = aiClient || require('../services/ai.service').ai;
    const { role, skills, location, remoteOnly } = deriveProfileQuery(profile);

    const prompt = [
        'Find up to 10 currently-open job posting URLs from Indian job platforms (Naukri.com, MyInternships.in, Internshala.com, LinkedIn India, Indeed India, or Indian company career pages) matching this candidate profile:',
        `- Target role: ${role}`,
        `- Top technical skills: ${skills.length > 0 ? skills.join(', ') : 'General software development'}`,
        `- Preferred location: ${location}${remoteOnly ? ' (Remote preferred)' : ''}`,
        '',
        'Return ONLY real, currently-open http/https job posting URLs. Do NOT fabricate URLs. Do not include the same URL twice.',
        'Return valid JSON only matching this exact shape:',
        '{ "jobs": [{ "title": "string", "company": "string", "location": "string", "url": "https://...", "source": "string" }] }',
        'If you cannot find real URLs, return { "jobs": [] }.'
    ].join('\n');

    const response = await callGeminiWithRetry(
        ({ model }) => client.models.generateContent({
            model,
            contents: prompt,
            config: {
                responseMimeType: 'application/json',
                tools: [{ googleSearch: {} }]
            }
        }),
        { model: GEMINI_MODEL, fallbackModels: GEMINI_FALLBACK_MODELS }
    );

    const rawText = stripJsonCodeFence(response?.text || '{}');
    let parsedJson;
    try {
        parsedJson = JSON.parse(rawText);
    } catch {
        return { jobs: [], query: { role, skills, location } };
    }

    const validated = JobFinderResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
        return { jobs: [], query: { role, skills, location } };
    }

    const seenUrls = new Set();
    const deduped = [];
    for (const item of validated.data.jobs) {
        if (!seenUrls.has(item.url)) {
            seenUrls.add(item.url);
            deduped.push(item);
        }
    }

    return {
        jobs: deduped.slice(0, 10),
        query: { role, skills, location }
    };
}

function buildLiveJobSources(plan) {
    const primaryRole = encodeURIComponent(plan.role || plan.skills[0] || 'software');
    const primaryTag = encodeURIComponent((plan.skills[0] || 'javascript').toLowerCase().replace(/[^a-z0-9]/g, ''));

    return [
        { type: 'api', name: 'remotive', url: `https://remotive.com/api/remote-jobs?search=${primaryRole}&limit=20` },
        { type: 'api', name: 'jobicy', url: `https://jobicy.com/api/v2/remote-jobs?count=20${primaryTag ? `&tag=${primaryTag}` : ''}` },
        { type: 'api', name: 'himalayas', url: 'https://himalayas.app/jobs/api?limit=20' },
        { type: 'api', name: 'arbeitnow', url: 'https://www.arbeitnow.com/api/job-board-api' }
    ];
}

async function discoverJobsForProfile(
    profile,
    {
        fetchFn = fetch,
        discoverJobsFn = discoverJobs,
        normalizeListingFn = normalizeListing,
        indiaProviders = null,
        env = process.env,
        maxResults = 25
    } = {}
) {
    const plan = buildSearchPlan(profile);
    if (!plan.role) {
        return {
            listings: [],
            targetRoleMissing: true,
            query: { role: null, skills: plan.skills, location: plan.location, queries: [] },
            diagnostics: {
                queryCount: 0,
                sourcesAttempted: [],
                successfulSources: [],
                failedSources: [],
                sourceErrors: [],
                rawCount: 0,
                validCount: 0,
                roleMatchedCount: 0,
                locationMatchedCount: 0,
                indiaCompatibleCount: 0,
                worldwideRemoteCount: 0,
                rejectedLocationCount: 0,
                unknownLocationCount: 0,
                duplicatesRemoved: 0
            }
        };
    }

    const sources = buildLiveJobSources(plan);
    const locPrefs = getPreferredLocationPrefs(profile);
    const isIndiaPref = normalizeRoleText(locPrefs.country) === 'india';
    const availableIndiaProviders = Array.isArray(indiaProviders)
        ? indiaProviders
        : (isIndiaPref ? createIndiaProviderAdapters() : []);

    const configuredIndiaProviders = [];
    const unconfiguredProviders = [];
    for (const provider of availableIndiaProviders) {
        if (provider.isConfigured(env)) {
            configuredIndiaProviders.push(provider);
        } else {
            unconfiguredProviders.push({
                name: provider.name,
                label: provider.label,
                requiredEnvVars: provider.requiredEnvVars,
                reason: `Missing credentials: ${provider.requiredEnvVars.join(', ')}`
            });
        }
    }

    const sourcesAttempted = [
        ...configuredIndiaProviders.map((p) => p.name),
        ...sources.map((s) => s.name)
    ];

    const fastSkipAiClient = {
        interactions: {
            async create() {
                throw new Error('Skipped per-item AI skill fallback during batch discovery');
            }
        }
    };

    const indiaResults = await Promise.all(
        configuredIndiaProviders.map(async (provider) => {
            try {
                const res = await provider.search({
                    role: plan.role,
                    city: locPrefs.city,
                    country: locPrefs.country || 'India',
                    skills: plan.skills,
                    remoteOnly: locPrefs.remoteOnly,
                    fetchFn,
                    env
                });
                if (res.status !== 'ok') {
                    return {
                        name: provider.name,
                        ok: false,
                        listings: [],
                        error: res.error || 'India provider failed'
                    };
                }
                const normalizedListings = [];
                for (const rawItem of res.rawItems || []) {
                    try {
                        const norm = await normalizeListingFn(
                            rawItem,
                            { type: 'api', name: provider.name, url: res.sourceUrl || 'https://applymate.local' },
                            { aiClient: fastSkipAiClient }
                        );
                        normalizedListings.push(norm);
                    } catch {
                        // Skip malformed individual item without failing provider batch
                    }
                }
                return {
                    name: provider.name,
                    ok: true,
                    listings: normalizedListings,
                    error: null
                };
            } catch (err) {
                return {
                    name: provider.name,
                    ok: false,
                    listings: [],
                    error: err.message
                };
            }
        })
    );

    const perSourceResults = [
        ...indiaResults,
        ...(await Promise.all(
            sources.map(async (source) => {
                try {
                    const maxItems = source.name === 'arbeitnow' ? 100 : 40;
                    const res = await discoverJobsFn([source], {
                        fetchFn,
                        aiClient: fastSkipAiClient,
                        maxItemsPerSource: maxItems
                    });
                    const listings = Array.isArray(res?.listings) ? res.listings : [];
                    const errors = Array.isArray(res?.errors) ? res.errors : [];
                    const sourceFailed = listings.length === 0 && errors.length > 0;
                    return {
                        name: source.name,
                        ok: !sourceFailed,
                        listings,
                        error: sourceFailed ? (errors[0]?.message || 'Source returned no listings') : null
                    };
                } catch (err) {
                    return {
                        name: source.name,
                        ok: false,
                        listings: [],
                        error: err.message
                    };
                }
            })
        ))
    ];

    const successfulSources = [];
    const failedSources = [];
    const sourceErrors = [];
    const allListings = [];

    for (const r of perSourceResults) {
        if (r.ok) {
            successfulSources.push(r.name);
            allListings.push(...r.listings);
        } else {
            failedSources.push(r.name);
            sourceErrors.push({ source: r.name, message: r.error || 'Failed to fetch source' });
        }
    }

    const rawCount = allListings.length;
    const seenFingerprints = new Set();
    const deduped = [];
    let duplicatesRemoved = 0;

    for (const item of allListings) {
        if (item.fingerprint && seenFingerprints.has(item.fingerprint)) {
            duplicatesRemoved += 1;
            continue;
        }
        if (item.fingerprint) seenFingerprints.add(item.fingerprint);
        deduped.push({
            listing: item,
            relevance: scoreListingRelevance(item, plan)
        });
    }

    // Strict target-role filtering followed by strict location eligibility filtering
    const roleMatched = deduped.filter((d) => d.relevance > 0);
    let indiaCompatibleCount = 0;
    let worldwideRemoteCount = 0;
    let rejectedLocationCount = 0;
    let unknownLocationCount = 0;
    const eligible = [];

    for (const d of roleMatched) {
        const locEval = evaluateLocationEligibility(d.listing, profile);
        if (locEval.eligible) {
            if (locEval.status === 'eligible_local') indiaCompatibleCount += 1;
            else if (locEval.status === 'eligible_worldwide') worldwideRemoteCount += 1;
            eligible.push(d);
        } else if (locEval.status === 'unknown') {
            unknownLocationCount += 1;
        } else {
            rejectedLocationCount += 1;
        }
    }

    const ranked = eligible
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, maxResults)
        .map((d) => d.listing);

    return {
        listings: ranked,
        targetRoleMissing: false,
        query: {
            role: plan.role,
            alternativeTitles: plan.alternativeTitles,
            skills: plan.skills,
            location: plan.location,
            queries: plan.queries
        },
        diagnostics: {
            queryCount: plan.queries.length,
            sourcesAttempted,
            successfulSources,
            failedSources,
            unconfiguredProviders,
            sourceErrors,
            rawCount,
            validCount: deduped.length,
            roleMatchedCount: roleMatched.length,
            locationMatchedCount: eligible.length,
            indiaCompatibleCount,
            worldwideRemoteCount,
            rejectedLocationCount,
            unknownLocationCount,
            duplicatesRemoved
        }
    };
}

module.exports = {
    JobFinderLinkSchema,
    JobFinderResponseSchema,
    getPrimaryTargetRole,
    getAcceptedAlternativeTitles,
    getPreferredLocationPrefs,
    evaluateLocationEligibility,
    matchesLocationPreference,
    matchesTargetRole,
    deriveProfileQuery,
    buildSearchPlan,
    scoreListingRelevance,
    findJobLinksForProfile,
    discoverJobsForProfile
};
