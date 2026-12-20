const { z } = require('zod');
const { GEMINI_MODEL, GEMINI_FALLBACK_MODELS } = require('../services/ai.service');
const { callGeminiWithRetry } = require('../services/geminiRetry.service');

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

function deriveProfileQuery(profile) {
    const target = Array.isArray(profile?.targetJobProfiles) ? profile.targetJobProfiles[0] : null;
    const exp = Array.isArray(profile?.experience) ? [...profile.experience] : [];
    const role = target?.targetTitle
        ? String(target.targetTitle).trim()
        : (exp[0]?.role ? String(exp[0].role).trim() : 'Software Developer');
    const targetSkills = Array.isArray(target?.requiredSkills) && target.requiredSkills.length > 0
        ? target.requiredSkills
        : (Array.isArray(target?.preferredTechnologies) ? target.preferredTechnologies : []);
    const profileSkills = Array.isArray(profile?.skills?.technical) ? profile.skills.technical : [];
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

module.exports = {
    JobFinderLinkSchema,
    JobFinderResponseSchema,
    deriveProfileQuery,
    findJobLinksForProfile
};
