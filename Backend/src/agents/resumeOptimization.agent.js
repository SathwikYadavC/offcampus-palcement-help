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
        summary: profile?.summary || null,
        skills: profile?.skills || { technical: [], soft: [], tools: [], languages: [] },
        experience: profile?.experience || [],
        education: profile?.education || [],
        projects: profile?.projects || [],
        certifications: profile?.certifications || []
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
Rewrite the candidate's summary and the descriptions of existing experience entries to align with the job's required skills. You may reorder skills and experience by relevance. You may NOT add skills, employers, dates, degrees, certifications, or projects that are not in the provided candidate profile. Every skill, company, role, date, degree, institution, project name, and certification you output must appear verbatim in the provided candidate profile.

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
    const sanitizedSkills = {};
    for (const cat of categories) {
        const allowedMap = new Map();
        for (const s of sourceSkills[cat] || []) {
            const k = normText(s);
            if (k) allowedMap.set(k, s);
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
        const allowedTech = new Map((src.technologies || []).map((t) => [normText(t), t]));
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

    // 6. Certifications: name must match profile.certifications
    const sourceCerts = Array.isArray(profile?.certifications) ? profile.certifications : [];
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
            margin: { top: '20mm', bottom: '20mm', left: '15mm', right: '15mm' }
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

/**
 * TailoredResume JSON -> buildResumeHtml (pure) -> HTML -> Puppeteer -> PDF.
 * No LLM call anywhere in this path. The PDF content is a deterministic
 * function of TailoredResume JSON.
 */
async function renderTailoredResumePdf(
    tailoredResume,
    { htmlToPdfFn = null, puppeteerLib = puppeteer } = {}
) {
    const html = buildResumeHtml(tailoredResume);
    const pdfBuffer = htmlToPdfFn
        ? await htmlToPdfFn(html)
        : await renderHtmlToPdf(html, { puppeteerLib });

    if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
        throw new ResumeOptimizationError('PDF renderer returned an empty buffer.', 502, 'EMPTY_PDF');
    }
    if (pdfBuffer.length > MAX_PDF_BYTES) {
        throw new ResumeOptimizationError('Generated PDF exceeds 10 MB size limit.', 413, 'PDF_TOO_LARGE');
    }

    return {
        buffer: pdfBuffer,
        bytes: pdfBuffer.length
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
