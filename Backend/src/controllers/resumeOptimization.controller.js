const { z } = require('zod');
const { ResumeOptimizationError } = require('../agents/resumeOptimization.agent');
const {
    generateAndSaveTailoredResume,
    listTailoredResumes,
    getTailoredResume,
    deleteTailoredResume,
    getPdfStream
} = require('../services/resumeOptimization.service');

const generateRequestSchema = z.object({
    jobId: z.string().trim().min(1),
    useMatch: z.boolean().default(true)
});

function sanitizeFilenameSegment(s) {
    return String(s || '')
        .replace(/[\\/:*?"<>|']/g, '')
        .replace(/[,;]+/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
}

function buildResumeFilename(tailoredResume, jobId) {
    const fullName = sanitizeFilenameSegment(tailoredResume?.contact?.fullName || '');
    const company = sanitizeFilenameSegment(tailoredResume?.targetRole?.company || '');
    const role = sanitizeFilenameSegment(tailoredResume?.targetRole?.title || '');
    if (!fullName || !company || !role) {
        return `tailored-resume-${jobId}.pdf`;
    }
    const base = [fullName, company, role].join('_').slice(0, 116).replace(/_+$/g, '');
    return `${base}.pdf`;
}

function createResumeOptimizationController({
    generateAndSaveFn = generateAndSaveTailoredResume,
    listTailoredResumesFn = listTailoredResumes,
    getTailoredResumeFn = getTailoredResume,
    deleteTailoredResumeFn = deleteTailoredResume,
    getPdfStreamFn = getPdfStream
} = {}) {
    async function generateTailoredResumeHandler(req, res) {
        const parsed = generateRequestSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Valid jobId is required.',
                errors: parsed.error.issues.map((i) => i.message)
            });
        }

        try {
            const tailoredResume = await generateAndSaveFn(
                req.user.id,
                parsed.data.jobId,
                { useMatch: parsed.data.useMatch }
            );
            return res.status(200).json({
                success: true,
                message: 'Tailored resume generated successfully',
                tailoredResume
            });
        } catch (error) {
            if (error instanceof ResumeOptimizationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Resume optimization failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not generate tailored resume.'
            });
        }
    }

    async function getTailoredResumeHandler(req, res) {
        try {
            const tailoredResume = await getTailoredResumeFn(req.user.id, req.params.jobId);
            if (!tailoredResume) {
                return res.status(404).json({
                    success: false,
                    message: 'Tailored resume not found'
                });
            }
            return res.status(200).json({
                success: true,
                tailoredResume
            });
        } catch (error) {
            console.error('Failed to fetch tailored resume:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not fetch tailored resume.'
            });
        }
    }

    async function downloadTailoredResumePdfHandler(req, res) {
        try {
            const { stream, fileName, tailoredResume } = await getPdfStreamFn(req.user.id, req.params.jobId);
            const filename = tailoredResume
                ? buildResumeFilename(tailoredResume, req.params.jobId)
                : (fileName || `tailored-resume-${req.params.jobId}.pdf`);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.setHeader('X-Resume-Filename', filename);
            return stream.pipe(res);
        } catch (error) {
            if (error instanceof ResumeOptimizationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Failed to download tailored resume PDF:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not download tailored resume PDF.'
            });
        }
    }

    async function deleteTailoredResumeHandler(req, res) {
        try {
            const deleted = await deleteTailoredResumeFn(req.user.id, req.params.jobId);
            if (!deleted) {
                return res.status(404).json({
                    success: false,
                    message: 'Tailored resume not found'
                });
            }
            return res.status(200).json({
                success: true,
                message: 'Tailored resume deleted successfully'
            });
        } catch (error) {
            console.error('Failed to delete tailored resume:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not delete tailored resume.'
            });
        }
    }

    async function listTailoredResumesHandler(req, res) {
        try {
            const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
            const { items, pagination } = await listTailoredResumesFn(req.user.id, { page, limit });
            const resumes = items.map((doc) => {
                const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
                if (obj.pdf && typeof obj.pdf === 'object') {
                    const { buffer: _b, ...safePdf } = obj.pdf;
                    obj.pdf = safePdf;
                }
                return {
                    _id: obj._id,
                    jobId: obj.jobId,
                    targetRole: obj.targetRole,
                    metadata: obj.metadata,
                    pdf: obj.pdf,
                    createdAt: obj.createdAt,
                    updatedAt: obj.updatedAt
                };
            });
            return res.status(200).json({
                success: true,
                resumes,
                pagination
            });
        } catch (error) {
            console.error('Failed to list tailored resumes:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not list tailored resumes.'
            });
        }
    }

    return {
        generateTailoredResume: generateTailoredResumeHandler,
        listTailoredResumes: listTailoredResumesHandler,
        getTailoredResume: getTailoredResumeHandler,
        downloadTailoredResumePdf: downloadTailoredResumePdfHandler,
        deleteTailoredResume: deleteTailoredResumeHandler
    };
}

const defaultController = createResumeOptimizationController();

module.exports = {
    createResumeOptimizationController,
    sanitizeFilenameSegment,
    buildResumeFilename,
    generateTailoredResume: defaultController.generateTailoredResume,
    listTailoredResumes: defaultController.listTailoredResumes,
    getTailoredResume: defaultController.getTailoredResume,
    downloadTailoredResumePdf: defaultController.downloadTailoredResumePdf,
    deleteTailoredResume: defaultController.deleteTailoredResume
};
