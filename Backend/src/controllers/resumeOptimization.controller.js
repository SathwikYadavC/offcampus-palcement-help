const { z } = require('zod');
const { ResumeOptimizationError } = require('../agents/resumeOptimization.agent');
const {
    generateAndSaveTailoredResume,
    getTailoredResume,
    deleteTailoredResume,
    getPdfStream
} = require('../services/resumeOptimization.service');

const generateRequestSchema = z.object({
    jobId: z.string().trim().min(1),
    useMatch: z.boolean().default(true)
});

function createResumeOptimizationController({
    generateAndSaveFn = generateAndSaveTailoredResume,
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
            const { stream, fileName } = await getPdfStreamFn(req.user.id, req.params.jobId);
            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="${fileName}"`
            });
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

    return {
        generateTailoredResume: generateTailoredResumeHandler,
        getTailoredResume: getTailoredResumeHandler,
        downloadTailoredResumePdf: downloadTailoredResumePdfHandler,
        deleteTailoredResume: deleteTailoredResumeHandler
    };
}

const defaultController = createResumeOptimizationController();

module.exports = {
    createResumeOptimizationController,
    generateTailoredResume: defaultController.generateTailoredResume,
    getTailoredResume: defaultController.getTailoredResume,
    downloadTailoredResumePdf: defaultController.downloadTailoredResumePdf,
    deleteTailoredResume: defaultController.deleteTailoredResume
};
