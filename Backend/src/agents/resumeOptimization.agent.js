const { z } = require('zod');
const puppeteer = require('puppeteer');
const { GEMINI_MODEL, GEMINI_FALLBACK_MODELS } = require('../services/ai.service');
const { callGeminiWithRetry } = require('../services/geminiRetry.service');
const { buildResumeHtml } = require('./renderers/resumeHtml.renderer');
const {
    TailoredResumeSchema,
    TailoredResumeDraftSchema
} = require('./schemas/tailoredResume.schema');

const OPTIMIZATION_VERSION = '1.0.0';
const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

class ResumeOptimizationError extends Error {
    constructor(message, statusCode = 500, code = 'RESUME_OPTIMIZATION_ERROR') {
        super(message);
        this.name = 'ResumeOptimizationError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

function normText(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function normDateOrYear(value) {
    if (value === null || value === undefined || value === '') return null;
    return String(value).trim();
}

function buildContactFromProfile(profile) {
    const p = profile?.personalInfo || {};
    const links = [p.linkedin, p.github, p.portfolio]
        .filter((l) => typeof l === 'string' && l.trim().length > 0)
        .map((l) => l.trim());
    return {
        fullName: p.fullName || null,
        email: p.email || null,
        phone: p.phone || null,
        location: p.location || null,
        links
    };
}

/**
 * Builds an injection-proof optimization prompt using ONLY structured profile
 * and job fields (never job.description.raw or raw resume text).
 */
function buildOptimizationPrompt(profile, job, match = null) {
    const structuredProfile = {
        personalInfo: buildContactFromProfile(profile),
        summary: profile?.summary || null,
        professionalDetails: profile?.professionalDetails || null,
        skills: profile?.skills || { technical: [], soft: [], tools: [], languages: [] },
        skillDetails: profile?.skillDetails || [],
        experience: profile?.experience || [],
        education: profile?.education || [],
        projects: profile?.projects || [],
        certifications: profile?.certifications || [],
        certificationDetails: profile?.certificationDetails || [],
        achievements: profile?.achievements || [],
        additionalInfo: profile?.additionalInfo || null,
        targetJobProfiles: profile?.targetJobProfiles || []
    };

    const structuredJob = {
        title: job?.role?.title || 'Target Role',
        company: job?.company?.name || 'Target Company',
        requiredSkills: job?.skills?.required || [],
        preferredSkills: job?.skills?.preferred || [],
        experienceLevel: job?.experienceLevel || 'unspecified'
    };

    const matchContext = match
        ? {
            score: match.score,
            weights: match.scoreBreakdown?.weights || match.weights || null,
            matchingSkills: match.matchingSkills || null,
            missingSkills: match.missingSkills || null
        }
        : null;

    return `You are the Resume Optimization Agent for ApplyMate AI.
You are tailoring the candidate's resume for a specific job using their complete verified profile. Return a JSON object with these sections:

- summary: 2-3 sentences (<= 60 words). Rewrite using verified summary/professionalDetails to align with the job's required skills and targetJobProfiles preferences.
- skills: { technical, soft, tools, languages }. Reorder each array by relevance to the job. Every skill MUST appear verbatim in the candidate profile's corresponding skill category (technical may also draw from frameworks/libraries/databases/cloudPlatforms; tools may also draw from devopsTools/testingTools/software) — do not add unverified skills.
- experience: array of { company, role, startDate, endDate, description, highlights }.
  * Keep every relevant entry from the profile. Do not add or remove companies, roles, or dates.
  * Use each entry's detailedDescription, responsibilities, achievements, technologies, tools, and quantifiableResults from the profile to write description (1-2 sentences) and highlights (2-5 bullet points per role, starting with a strong action verb).
  * Never invent metrics, outcomes, or responsibilities not supported by the profile.
- projects: array of { name, description, technologies, url }. Select the most relevant projects for this job based on required/preferred skills. Use overview, personalImplementation, architecture, keyFeatures, and results to craft a strong description. Do not add technologies not in the profile's project.
- education: array of { institution, degree, fieldOfStudy, startYear, graduationYear, grade }. Keep exactly as in the profile.
- certifications: array of strings. Keep as in profile (from certifications or certificationDetails).
- achievements: array of short one-line statements (max 4). Only include achievements that appear in the candidate profile — sources: profile achievements, experience highlights/achievements/quantifiableResults, project descriptions/results, certifications, additionalInfo.awards, or summary. If the profile has no achievements to draw from, return an empty array.

RULES:
- ONE PAGE. The resume must fit on a single A4 page. Prefer 2-3 bullets per role, concise summary, tight skills lines. Do not pad.
- ATS-friendly: plain text, no tables, no graphics, no icons. Standard section headings.
- Do not fabricate metrics, dates, employers, skills, technologies, certifications, or achievements. Every factual claim must appear in the candidate profile.

Candidate Profile (only source of truth):
${JSON.stringify(structuredProfile, null, 2)}

Target Job (structured requirements only):
${JSON.stringify(structuredJob, null, 2)}
${matchContext ? `\nMatch Context:\n${JSON.stringify(matchContext, null, 2)}` : ''}

Return a JSON object matching the draft tailored resume schema.`;
}

/**
 * Deterministic factual-consistency guard.
 * Runs pre-Zod on the parsed LLM draft (plus source contact/targetRole) to
 * guarantee that no fabricated skills, experience, education, projects,
 * certifications, or contact details survive.
 */
function checkFactualConsistency(tailoredResume, profile, job = null) {
    const removed = [];
    const safe = tailoredResume && typeof tailoredResume === 'object' ? { ...tailoredResume } : {};

    // 1. Force-overwrite contact & targetRole from source truth
    const sourceContact = buildContactFromProfile(profile);
    if (safe.contact?.email && sourceContact.email && normText(safe.contact.email) !== normText(sourceContact.email)) {
        removed.push(`Fabricated contact email corrected: ${safe.contact.email}`);
    }
    safe.contact = sourceContact;

    if (job) {
        safe.targetRole = {
            title: job?.role?.title || safe.targetRole?.title || 'Role',
            company: job?.company?.name || safe.targetRole?.company || 'Company'
        };
    }

    // 2. Skills subset check per category
    const categories = ['technical', 'soft', 'tools', 'languages'];
    const sourceSkills = profile?.skills || {};
    const extraCategoryMap = {
        technical: ['frameworks', 'libraries', 'databases', 'cloudPlatforms', 'domainSpecific'],
        tools: ['devopsTools', 'testingTools', 'software'],
        soft: [],
        languages: []
    };
    const sanitizedSkills = {};
    for (const cat of categories) {
        const allowedMap = new Map();
        const catSources = [cat, ...(extraCategoryMap[cat] || [])];
        for (const srcCat of catSources) {
            for (const s of sourceSkills[srcCat] || []) {
                const k = normText(s);
                if (k) allowedMap.set(k, s);
            }
        }
        const incoming = Array.isArray(safe.skills?.[cat]) ? safe.skills[cat] : [];
        const kept = [];
        const seen = new Set();
        for (const s of incoming) {
            const k = normText(s);
            if (!k) continue;
            if (allowedMap.has(k)) {
                if (!seen.has(k)) {
                    seen.add(k);
                    kept.push(allowedMap.get(k));
                }
            } else {
                removed.push(`Fabricated skill removed: ${s}`);
            }
        }
        sanitizedSkills[cat] = kept;
    }
    safe.skills = sanitizedSkills;

    // 3. Experience tuple check: (company, role, startDate, endDate)
    const sourceExp = Array.isArray(profile?.experience) ? profile.experience : [];
    const expTuple = (e) => [
        normText(e?.company),
        normText(e?.role),
        normDateOrYear(e?.startDate) ?? '',
        normDateOrYear(e?.endDate) ?? ''
    ].join('|');
    const allowedExpMap = new Map(sourceExp.map((e) => [expTuple(e), e]));

    const keptExp = [];
    for (const entry of Array.isArray(safe.experience) ? safe.experience : []) {
        const key = expTuple(entry);
        const src = allowedExpMap.get(key);
        if (!src) {
            removed.push(`Fabricated experience removed: ${entry?.company || 'Unknown'} / ${entry?.role || 'Unknown'}`);
            continue;
        }
        const rawHighlights = Array.isArray(entry.highlights) ? entry.highlights : [];
        const highlights = rawHighlights
            .map((h) => (typeof h === 'string' ? h.trim() : ''))
            .filter(Boolean);
        const description = Array.isArray(entry.description)
            ? entry.description.map((d) => (typeof d === 'string' ? d.trim() : '')).filter(Boolean)
            : [];

        keptExp.push({
            company: src.company,
            role: src.role,
            startDate: src.startDate ?? null,
            endDate: src.endDate ?? null,
            description,
            highlights
        });
    }
    safe.experience = keptExp;

    // 4. Education tuple check: (institution, degree, fieldOfStudy, startYear, graduationYear)
    const sourceEdu = Array.isArray(profile?.education) ? profile.education : [];
    const eduTuple = (e) => [
        normText(e?.institution),
        normText(e?.degree),
        normText(e?.fieldOfStudy),
        normDateOrYear(e?.startYear) ?? '',
        normDateOrYear(e?.graduationYear) ?? ''
    ].join('|');
    const allowedEduMap = new Map(sourceEdu.map((e) => [eduTuple(e), e]));

    const keptEdu = [];
    for (const entry of Array.isArray(safe.education) ? safe.education : []) {
        const src = allowedEduMap.get(eduTuple(entry));
        if (!src) {
            removed.push(`Fabricated education removed: ${entry?.institution || 'Unknown'} / ${entry?.degree || 'Unknown'}`);
            continue;
        }
        keptEdu.push({
            institution: src.institution,
            degree: src.degree,
            fieldOfStudy: src.fieldOfStudy ?? null,
            startYear: src.startYear ?? null,
            graduationYear: src.graduationYear ?? null,
            grade: src.grade ?? null
        });
    }
    safe.education = keptEdu;

    // 5. Projects: name must match; technologies must be subset of source project's technologies
    const sourceProjects = Array.isArray(profile?.projects) ? profile.projects : [];
    const allowedProjectsMap = new Map(sourceProjects.map((p) => [normText(p?.name), p]));

    const keptProjects = [];
    for (const proj of Array.isArray(safe.projects) ? safe.projects : []) {
        const src = allowedProjectsMap.get(normText(proj?.name));
        if (!src) {
            removed.push(`Fabricated project removed: ${proj?.name || 'Unknown'}`);
            continue;
        }
        const allowedTech = new Map(
            [...(src.technologies || []), ...(src.tools || [])].map((t) => [normText(t), t])
        );
        const keptTech = [];
        for (const t of Array.isArray(proj.technologies) ? proj.technologies : []) {
            const k = normText(t);
            if (allowedTech.has(k)) {
                keptTech.push(allowedTech.get(k));
            } else if (k) {
                removed.push(`Fabricated project technology removed: ${t}`);
            }
        }
        keptProjects.push({
            name: src.name,
            description: typeof proj.description === 'string' && proj.description.trim()
                ? proj.description.trim()
                : (src.description || ''),
            technologies: keptTech,
            url: src.url ?? null
        });
    }
    safe.projects = keptProjects;

    // 6. Certifications: name must match profile.certifications or profile.certificationDetails
    const sourceCerts = [
        ...(Array.isArray(profile?.certifications) ? profile.certifications : []),
        ...(Array.isArray(profile?.certificationDetails)
            ? profile.certificationDetails.map((c) => c?.name).filter(Boolean)
            : [])
    ];
    const allowedCerts = new Map(sourceCerts.map((c) => [normText(c), c]));
    const keptCerts = [];
    for (const cert of Array.isArray(safe.certifications) ? safe.certifications : []) {
        const certName = typeof cert === 'string' ? cert : cert?.name;
        const k = normText(certName);
        if (k && allowedCerts.has(k)) {
            keptCerts.push(allowedCerts.get(k));
        } else if (k) {
            removed.push(`Fabricated certification removed: ${certName}`);
        }
    }
    safe.certifications = keptCerts;

    // 7. Achievements: must be a substring of profile summary, experience descriptions/highlights/achievements/results, project descriptions/results, certifications, structured achievements, or awards
    const sourceAchievements = Array.isArray(profile?.achievements) ? profile.achievements : [];
    const sourceAwards = Array.isArray(profile?.additionalInfo?.awards) ? profile.additionalInfo.awards : [];
    const achievementCorpusParts = [
        profile?.summary || '',
        profile?.professionalDetails?.background || '',
        ...(Array.isArray(profile?.professionalDetails?.careerAchievements)
            ? profile.professionalDetails.careerAchievements
            : []),
        ...sourceExp.flatMap((e) => [
            ...(Array.isArray(e?.description) ? e.description : [e?.description || '']),
            e?.detailedDescription || '',
            ...(Array.isArray(e?.responsibilities) ? e.responsibilities : []),
            ...(Array.isArray(e?.highlights) ? e.highlights : []),
            ...(Array.isArray(e?.achievements) ? e.achievements : []),
            ...(Array.isArray(e?.quantifiableResults) ? e.quantifiableResults : [])
        ]),
        ...sourceProjects.flatMap((p) => [
            p?.description || '',
            p?.overview || '',
            p?.personalImplementation || '',
            p?.results || ''
        ]),
        ...sourceCerts.map((c) => (typeof c === 'string' ? c : c?.name || '')),
        ...sourceAchievements.flatMap((a) => [a?.title || '', a?.description || '', a?.metrics || '']),
        ...sourceAwards
    ];
    const achievementCorpus = normText(achievementCorpusParts.join(' '));
    const keptAchievements = [];
    for (const ach of Array.isArray(safe.achievements) ? safe.achievements : []) {
        const text = typeof ach === 'string' ? ach.trim() : '';
        const k = normText(text);
        if (!k) continue;
        if (achievementCorpus && achievementCorpus.includes(k)) {
            keptAchievements.push(text);
        } else {
            removed.push(`Unverified achievement removed: ${text.slice(0, 80)}`);
        }
    }
    safe.achievements = keptAchievements;

    safe.removedContent = removed;
    return { sanitized: safe, removed };
}

/**
 * Calls Gemini to tailor the resume, runs factual consistency checks, and
 * validates against TailoredResumeSchema. Fails visibly on Gemini/JSON error.
 */
async function optimizeResume(profile, job, match = null, aiClient = null) {
    const userId = String(profile?.user || profile?.userId || '');
    const jobId = String(job?._id || job?.id || '');
    if (!userId || !jobId) {
        throw new ResumeOptimizationError('Valid profile userId and jobId are required.', 400, 'INVALID_INPUT');
    }

    const client = aiClient || require('../services/ai.service').ai;
    const prompt = buildOptimizationPrompt(profile, job, match);

    let response;
    try {
        response = await callGeminiWithRetry(
            ({ model }) => client.interactions.create({
                model,
                input: prompt,
                response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: z.toJSONSchema(TailoredResumeDraftSchema)
                }
            }),
            { model: GEMINI_MODEL, fallbackModels: GEMINI_FALLBACK_MODELS }
        );
    } catch {
        throw new ResumeOptimizationError(
            'AI service failed to optimize the resume.',
            502,
            'AI_SERVICE_ERROR'
        );
    }

    if (!response || typeof response.output_text !== 'string' || !response.output_text.trim()) {
        throw new ResumeOptimizationError(
            'AI service returned an empty tailored resume.',
            502,
            'EMPTY_MODEL_OUTPUT'
        );
    }

    let parsedDraft;
    try {
        parsedDraft = JSON.parse(response.output_text);
    } catch {
        throw new ResumeOptimizationError(
            'AI service returned malformed JSON for tailored resume.',
            502,
            'MALFORMED_MODEL_JSON'
        );
    }

    const candidateDoc = {
        userId,
        jobId,
        ...(match?._id || match?.id ? { matchId: String(match._id || match.id) } : {}),
        targetRole: {
            title: job?.role?.title || 'Role',
            company: job?.company?.name || 'Company'
        },
        contact: parsedDraft.contact,
        summary: typeof parsedDraft.summary === 'string' ? parsedDraft.summary : '',
        skills: parsedDraft.skills,
        experience: parsedDraft.experience,
        education: parsedDraft.education,
        projects: parsedDraft.projects,
        certifications: parsedDraft.certifications,
        achievements: parsedDraft.achievements,
        metadata: {
            generatedAt: new Date().toISOString(),
            optimizationVersion: OPTIMIZATION_VERSION,
            ...(match?.score !== undefined ? { sourceMatchScore: match.score } : {}),
            ...(match?.jobSkillsSource || job?.skills?.extractionSource
                ? { jobSkillsSource: match?.jobSkillsSource || job?.skills?.extractionSource }
                : {})
        }
    };

    const { sanitized } = checkFactualConsistency(candidateDoc, profile, job);
    const validated = TailoredResumeSchema.safeParse(sanitized);
    if (!validated.success) {
        throw new ResumeOptimizationError(
            `Tailored resume failed schema validation: ${validated.error.issues[0]?.message || 'invalid'}`,
            502,
            'INVALID_MODEL_OUTPUT'
        );
    }

    return validated.data;
}

/**
 * Deterministically converts a TailoredResume JSON into structured markdown
 * suitable for the existing generateResumePdf helper in ai.service.js.
 */
function buildResumeMarkdown(tailoredResume) {
    const lines = [];
    const c = tailoredResume.contact || {};
    lines.push(`# ${c.fullName || 'Candidate'}`);
    const contactParts = [c.email, c.phone, c.location, ...(c.links || [])].filter(Boolean);
    if (contactParts.length) lines.push(contactParts.join(' | '));
    lines.push('');

    if (tailoredResume.summary) {
        lines.push('## Summary');
        lines.push(tailoredResume.summary);
        lines.push('');
    }

    const s = tailoredResume.skills || {};
    const allSkillLines = [
        s.technical?.length ? `Technical: ${s.technical.join(', ')}` : null,
        s.tools?.length ? `Tools: ${s.tools.join(', ')}` : null,
        s.soft?.length ? `Soft Skills: ${s.soft.join(', ')}` : null,
        s.languages?.length ? `Languages: ${s.languages.join(', ')}` : null
    ].filter(Boolean);
    if (allSkillLines.length) {
        lines.push('## Skills');
        lines.push(...allSkillLines);
        lines.push('');
    }

    if (tailoredResume.experience?.length) {
        lines.push('## Experience');
        for (const exp of tailoredResume.experience) {
            lines.push(`### ${exp.role} — ${exp.company} (${exp.startDate || ''} - ${exp.endDate || 'Present'})`);
            for (const item of [...(exp.highlights || []), ...(exp.description || [])]) {
                lines.push(`- ${item}`);
            }
        }
        lines.push('');
    }

    if (tailoredResume.projects?.length) {
        lines.push('## Projects');
        for (const proj of tailoredResume.projects) {
            lines.push(`### ${proj.name}${proj.technologies?.length ? ` (${proj.technologies.join(', ')})` : ''}`);
            if (proj.description) lines.push(proj.description);
        }
        lines.push('');
    }

    if (tailoredResume.education?.length) {
        lines.push('## Education');
        for (const edu of tailoredResume.education) {
            lines.push(`- ${edu.degree}${edu.fieldOfStudy ? ` in ${edu.fieldOfStudy}` : ''}, ${edu.institution} (${edu.graduationYear || ''})`);
        }
        lines.push('');
    }

    if (tailoredResume.certifications?.length) {
        lines.push('## Certifications');
        for (const cert of tailoredResume.certifications) {
            lines.push(`- ${cert}`);
        }
    }

    return lines.join('\n').trim();
}

/**
 * Renders an HTML string to an A4 PDF buffer via Puppeteer.
 * // Mirrors the Puppeteer HTML→PDF path in ai.service.js#generateResumePdf; kept local so ai.service.js stays unmodified. Reconcile into a shared helper in a later phase.
 */
async function renderHtmlToPdf(html, { puppeteerLib = puppeteer } = {}) {
    let browser;
    try {
        browser = await puppeteerLib.launch();
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'networkidle0' });
        return await page.pdf({
            format: 'A4',
            margin: { top: '12mm', bottom: '12mm', left: '14mm', right: '14mm' }
        });
    } catch (error) {
        if (error instanceof ResumeOptimizationError) {
            throw error;
        }
        throw new ResumeOptimizationError(
            `Failed to render tailored resume PDF: ${error.message}`,
            502,
            'PDF_RENDER_ERROR'
        );
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

async function countPdfPages(pdfBuffer) {
    try {
        const { PDFParse } = require('pdf-parse');
        if (typeof PDFParse === 'function') {
            const parser = new PDFParse({ data: pdfBuffer });
            const info = await parser.getInfo();
            if (typeof parser.destroy === 'function') {
                await parser.destroy().catch(() => {});
            }
            const pages = Number(info?.total ?? info?.numpages);
            if (Number.isFinite(pages) && pages > 0) {
                return pages;
            }
        }
    } catch {
        // Fallback to deterministic byte scan below
    }
    const matches = pdfBuffer.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 1;
}

function getLeastRecentExpIndex(experience) {
    if (!Array.isArray(experience) || experience.length === 0) return -1;
    let oldestIdx = 0;
    let oldestScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < experience.length; i += 1) {
        const rawEnd = experience[i]?.endDate;
        if (!rawEnd || String(rawEnd).trim().toLowerCase() === 'present') {
            continue;
        }
        const parsed = Date.parse(String(rawEnd));
        const score = Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER - i : parsed;
        if (score < oldestScore) {
            oldestScore = score;
            oldestIdx = i;
        }
    }
    return oldestIdx;
}

function cloneWithExperience(tailoredResume, experienceTransform) {
    const baseExp = Array.isArray(tailoredResume?.experience) ? tailoredResume.experience : [];
    const clonedExp = baseExp.map((e) => ({
        ...e,
        highlights: Array.isArray(e.highlights) ? [...e.highlights] : []
    }));
    experienceTransform(clonedExp);
    return {
        ...tailoredResume,
        experience: clonedExp
    };
}

/**
 * TailoredResume JSON -> buildResumeHtml (pure) -> HTML -> Puppeteer -> PDF.
 * Applies a bounded (max 5 attempts) deterministic one-page reduction loop.
 * No LLM call anywhere in this path.
 */
async function renderTailoredResumePdf(
    tailoredResume,
    {
        htmlToPdfFn = null,
        puppeteerLib = puppeteer,
        buildHtmlFn = buildResumeHtml,
        pageCountFn = null
    } = {}
) {
    const renderBuffer = async (doc, cssOpts) => {
        const html = buildHtmlFn(doc, cssOpts);
        const buf = htmlToPdfFn
            ? await htmlToPdfFn(html)
            : await renderHtmlToPdf(html, { puppeteerLib });
        if (!Buffer.isBuffer(buf) || buf.length === 0) {
            throw new ResumeOptimizationError('PDF renderer returned an empty buffer.', 502, 'EMPTY_PDF');
        }
        if (buf.length > MAX_PDF_BYTES) {
            throw new ResumeOptimizationError('Generated PDF exceeds 10 MB size limit.', 413, 'PDF_TOO_LARGE');
        }
        return buf;
    };

    const getPages = async (buf) => {
        if (pageCountFn) {
            const res = await pageCountFn(buf);
            if (typeof res === 'number') return res;
            return Number(res?.numpages ?? res?.total ?? 1);
        }
        return countPdfPages(buf);
    };

    const oldestIdx = getLeastRecentExpIndex(tailoredResume?.experience);
    const attempts = [
        {
            doc: cloneWithExperience(tailoredResume, () => {}),
            css: { fontSizePt: 10.5, lineHeight: 1.35 }
        },
        {
            doc: cloneWithExperience(tailoredResume, (exp) => {
                if (oldestIdx >= 0 && exp[oldestIdx]) {
                    exp[oldestIdx].highlights = exp[oldestIdx].highlights.slice(0, 3);
                }
            }),
            css: { fontSizePt: 10.5, lineHeight: 1.35 }
        },
        {
            doc: cloneWithExperience(tailoredResume, (exp) => {
                for (const e of exp) {
                    e.highlights = e.highlights.slice(0, 2);
                }
            }),
            css: { fontSizePt: 10.5, lineHeight: 1.35 }
        },
        {
            doc: cloneWithExperience(tailoredResume, (exp) => {
                for (const e of exp) {
                    e.highlights = e.highlights.slice(0, 2);
                }
            }),
            css: { fontSizePt: 10, lineHeight: 1.3 }
        },
        {
            doc: cloneWithExperience(tailoredResume, (exp) => {
                for (const e of exp) {
                    e.highlights = e.highlights.slice(0, 2);
                }
                if (oldestIdx >= 0 && exp[oldestIdx]) {
                    exp[oldestIdx].highlights = exp[oldestIdx].highlights.slice(0, 1);
                }
            }),
            css: { fontSizePt: 9.5, lineHeight: 1.25 }
        }
    ];

    let lastBuffer = null;
    for (let i = 0; i < attempts.length; i += 1) {
        const { doc, css } = attempts[i];
        lastBuffer = await renderBuffer(doc, css);
        const pages = await getPages(lastBuffer);
        if (pages <= 1) {
            return { buffer: lastBuffer, bytes: lastBuffer.length };
        }
    }

    console.warn('Resume exceeded one page after max reduction attempts');
    return {
        buffer: lastBuffer,
        bytes: lastBuffer.length
    };
}

/**
 * Top-level orchestration: loads profile, job, and optional match, runs
 * optimizeResume (with factual consistency check) and renders PDF.
 */
async function generateTailoredResume(
    userId,
    jobId,
    { useMatch = true } = {},
    {
        candidateProfileModel = require('../models/candidateProfile.model'),
        jobListingModel = require('../models/jobListing.model'),
        jobMatchModel = require('../models/jobMatch.model'),
        aiClient = null,
        pdfRendererFn = null,
        htmlToPdfFn = null,
        puppeteerLib = puppeteer
    } = {}
) {
    const profile = await candidateProfileModel.findOne({ user: userId });
    if (!profile) {
        throw new ResumeOptimizationError(
            'No candidate profile found for user — run Resume Intelligence first.',
            404,
            'PROFILE_NOT_FOUND'
        );
    }

    const job = await jobListingModel.findById(jobId);
    if (!job) {
        throw new ResumeOptimizationError('Job listing not found.', 404, 'JOB_NOT_FOUND');
    }

    let match = null;
    if (useMatch) {
        match = await jobMatchModel.findOne({ userId, jobId });
        if (!match) {
            throw new ResumeOptimizationError(
                'No job match found for this job — run Job Matching first.',
                404,
                'MATCH_NOT_FOUND'
            );
        }
    }

    const tailoredResume = await optimizeResume(profile, job, match, aiClient);
    const { buffer: pdfBuffer, bytes } = await renderTailoredResumePdf(tailoredResume, {
        htmlToPdfFn: htmlToPdfFn || pdfRendererFn,
        puppeteerLib
    });

    return {
        tailoredResume,
        pdfBuffer,
        pdfBytes: bytes
    };
}

module.exports = {
    ResumeOptimizationError,
    OPTIMIZATION_VERSION,
    MAX_PDF_BYTES,
    buildOptimizationPrompt,
    checkFactualConsistency,
    optimizeResume,
    buildResumeMarkdown,
    buildResumeHtml,
    renderHtmlToPdf,
    renderTailoredResumePdf,
    generateTailoredResume
};
