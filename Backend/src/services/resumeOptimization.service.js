const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const TailoredResumeModel = require('../models/tailoredResume.model');
const {
    generateTailoredResume,
    ResumeOptimizationError
} = require('../agents/resumeOptimization.agent');

const ARTIFACT_ROOT = path.resolve(__dirname, '../../uploads/tailored-resumes');

function sanitizeSegment(value) {
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function buildArtifactKey(userId, jobId) {
    return `${sanitizeSegment(userId)}_${sanitizeSegment(jobId)}_${Date.now()}.pdf`;
}

/**
 * Thin local artifact storage adapter (isolated so Phase 9 can swap to S3).
 */
async function saveArtifact(buffer, key, { artifactRoot = ARTIFACT_ROOT } = {}) {
    await fsp.mkdir(artifactRoot, { recursive: true });
    const fullPath = path.join(artifactRoot, key);
    await fsp.writeFile(fullPath, buffer);
    const relativePath = path.posix.join('uploads/tailored-resumes', key);
    return {
        storage: 'local',
        path: relativePath,
        key,
        bytes: buffer.length,
        generatedAt: new Date().toISOString()
    };
}

async function deleteArtifact(key, { artifactRoot = ARTIFACT_ROOT } = {}) {
    if (!key) return;
    const fullPath = path.join(artifactRoot, path.basename(key));
    try {
        await fsp.unlink(fullPath);
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }
    }
}

async function upsertTailoredResume(
    userId,
    jobId,
    tailoredResume,
    pdfBuffer = null,
    {
        tailoredResumeModel = TailoredResumeModel,
        saveArtifactFn = saveArtifact,
        deleteArtifactFn = deleteArtifact
    } = {}
) {
    const existing = await tailoredResumeModel.findOne({ userId, jobId });

    if (existing?.pdf?.key) {
        await deleteArtifactFn(existing.pdf.key);
    }

    let pdfMeta = tailoredResume.pdf;
    if (pdfBuffer) {
        const key = buildArtifactKey(userId, jobId);
        pdfMeta = await saveArtifactFn(pdfBuffer, key);
    }

    const payload = {
        ...tailoredResume,
        userId,
        jobId,
        ...(pdfMeta ? { pdf: pdfMeta } : {})
    };

    if (!existing) {
        return tailoredResumeModel.create(payload);
    }

    Object.assign(existing, {
        matchId: payload.matchId,
        targetRole: payload.targetRole,
        contact: payload.contact,
        summary: payload.summary,
        skills: payload.skills,
        experience: payload.experience,
        education: payload.education,
        projects: payload.projects,
        certifications: payload.certifications,
        removedContent: payload.removedContent,
        metadata: payload.metadata,
        pdf: payload.pdf
    });

    return existing.save();
}

async function getTailoredResume(userId, jobId, { tailoredResumeModel = TailoredResumeModel } = {}) {
    return tailoredResumeModel.findOne({ userId, jobId });
}

async function getTailoredResumeById(id, userId, { tailoredResumeModel = TailoredResumeModel } = {}) {
    return tailoredResumeModel.findOne({ _id: id, userId });
}

async function deleteTailoredResume(
    userId,
    jobId,
    {
        tailoredResumeModel = TailoredResumeModel,
        deleteArtifactFn = deleteArtifact
    } = {}
) {
    const existing = await tailoredResumeModel.findOne({ userId, jobId });
    if (!existing) {
        return null;
    }

    if (existing.pdf?.key) {
        await deleteArtifactFn(existing.pdf.key);
    }

    await tailoredResumeModel.deleteOne({ _id: existing._id, userId });
    return existing;
}

async function getPdfStream(
    userId,
    jobId,
    {
        tailoredResumeModel = TailoredResumeModel,
        artifactRoot = ARTIFACT_ROOT
    } = {}
) {
    const record = await tailoredResumeModel.findOne({ userId, jobId });
    if (!record) {
        throw new ResumeOptimizationError('Tailored resume not found.', 404, 'TAILORED_RESUME_NOT_FOUND');
    }

    const key = record.pdf?.key;
    if (!key) {
        throw new ResumeOptimizationError(
            'PDF artifact is not available for this tailored resume. Please regenerate.',
            404,
            'PDF_ARTIFACT_MISSING'
        );
    }

    const fullPath = path.join(artifactRoot, path.basename(key));
    try {
        await fsp.access(fullPath);
    } catch {
        throw new ResumeOptimizationError(
            'PDF file is missing from storage. Please regenerate the tailored resume.',
            404,
            'PDF_FILE_MISSING'
        );
    }

    return {
        stream: fs.createReadStream(fullPath),
        fileName: `tailored-resume-${sanitizeSegment(jobId)}.pdf`,
        bytes: record.pdf.bytes
    };
}

async function generateAndSaveTailoredResume(
    userId,
    jobId,
    { useMatch = true } = {},
    deps = {}
) {
    const { tailoredResume, pdfBuffer } = await generateTailoredResume(
        userId,
        jobId,
        { useMatch },
        deps
    );
    return upsertTailoredResume(userId, jobId, tailoredResume, pdfBuffer, deps);
}

module.exports = {
    ARTIFACT_ROOT,
    saveArtifact,
    deleteArtifact,
    upsertTailoredResume,
    getTailoredResume,
    getTailoredResumeById,
    deleteTailoredResume,
    getPdfStream,
    generateAndSaveTailoredResume
};
