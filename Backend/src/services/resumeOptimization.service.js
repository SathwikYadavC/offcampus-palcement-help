const path = require('node:path');
const TailoredResumeModel = require('../models/tailoredResume.model');
const artifactStorage = require('../adapters/artifactStorage.adapter');
const {
    generateTailoredResume,
    ResumeOptimizationError
} = require('../agents/resumeOptimization.agent');

const ARTIFACT_ROOT = path.resolve(__dirname, '../../uploads/tailored-resumes');

function sanitizeSegment(value) {
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function buildArtifactKey(userId, jobId) {
    return `tailored-resumes/${sanitizeSegment(userId)}_${sanitizeSegment(jobId)}_${Date.now()}.pdf`;
}

function normalizeAdapterKey(key) {
    if (!key) return key;
    return String(key).includes('/') ? String(key) : `tailored-resumes/${key}`;
}

async function saveArtifact(buffer, key) {
    const adapterKey = normalizeAdapterKey(key);
    const res = await artifactStorage.saveArtifact(buffer, adapterKey, { contentType: 'application/pdf' });
    return {
        storage: res.storage,
        path: path.posix.join('uploads', res.key),
        key: res.key,
        bytes: res.bytes,
        generatedAt: new Date().toISOString()
    };
}

async function deleteArtifact(key) {
    if (!key) return;
    await artifactStorage.deleteArtifact(normalizeAdapterKey(key));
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

async function listTailoredResumes(
    userId,
    { page = 1, limit = 20 } = {},
    { tailoredResumeModel = TailoredResumeModel } = {}
) {
    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const skip = (safePage - 1) * safeLimit;

    const [items, total] = await Promise.all([
        tailoredResumeModel
            .find({ userId })
            .sort({ updatedAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .select('_id jobId targetRole metadata pdf createdAt updatedAt'),
        tailoredResumeModel.countDocuments({ userId })
    ]);

    return {
        items,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit)
        }
    };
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
        getArtifactStreamFn = artifactStorage.getArtifactStream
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

    const stream = await getArtifactStreamFn(normalizeAdapterKey(key));
    if (!stream) {
        throw new ResumeOptimizationError(
            'PDF file is missing from storage. Please regenerate the tailored resume.',
            404,
            'PDF_FILE_MISSING'
        );
    }

    return {
        stream,
        fileName: `tailored-resume-${sanitizeSegment(jobId)}.pdf`,
        bytes: record.pdf.bytes,
        tailoredResume: record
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
    listTailoredResumes,
    getTailoredResume,
    getTailoredResumeById,
    deleteTailoredResume,
    getPdfStream,
    generateAndSaveTailoredResume
};
