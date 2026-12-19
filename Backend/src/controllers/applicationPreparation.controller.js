const { z } = require('zod');
const { ApplicationPreparationError } = require('../agents/applicationPreparation.agent');
const {
    generateAndSaveApplicationDraft,
    getApplicationDraft,
    updateUserAnswer,
    updateUserFieldValue,
    deleteApplicationDraft
} = require('../services/applicationPreparation.service');

const generateBodySchema = z.object({
    jobId: z.string().trim().min(1),
    useMatch: z.boolean().default(true),
    useTailoredResume: z.boolean().default(true)
});

const updateAnswerBodySchema = z.object({
    questionId: z.string().trim().min(1),
    answer: z.string().trim().min(1)
});

const updateFieldBodySchema = z.object({
    field: z.string().trim().min(1),
    value: z.string().trim().min(1)
});

function createApplicationPreparationController({
    generateAndSaveFn = generateAndSaveApplicationDraft,
    getDraftFn = getApplicationDraft,
    updateAnswerFn = updateUserAnswer,
    updateFieldFn = updateUserFieldValue,
    deleteDraftFn = deleteApplicationDraft
} = {}) {
    async function generateApplicationDraftHandler(req, res) {
        const parsed = generateBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Valid jobId is required.',
                errors: parsed.error.issues.map((i) => i.message)
            });
        }

        try {
            const draft = await generateAndSaveFn(req.user.id, parsed.data.jobId, {
                useMatch: parsed.data.useMatch,
                useTailoredResume: parsed.data.useTailoredResume
            });
            return res.status(200).json({
                success: true,
                message: 'Application draft prepared successfully',
                draft
            });
        } catch (error) {
            if (error instanceof ApplicationPreparationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Application preparation failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not prepare application draft.'
            });
        }
    }

    async function getApplicationDraftHandler(req, res) {
        try {
            const draft = await getDraftFn(req.user.id, req.params.jobId);
            if (!draft) {
                return res.status(404).json({
                    success: false,
                    message: 'Application draft not found'
                });
            }
            return res.status(200).json({
                success: true,
                draft
            });
        } catch (error) {
            console.error('Failed to fetch application draft:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not fetch application draft.'
            });
        }
    }

    async function updateAnswerHandler(req, res) {
        const parsed = updateAnswerBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Valid questionId and answer are required.'
            });
        }

        try {
            const draft = await updateAnswerFn(
                req.user.id,
                req.params.jobId,
                parsed.data.questionId,
                parsed.data.answer
            );
            return res.status(200).json({
                success: true,
                draft
            });
        } catch (error) {
            if (error instanceof ApplicationPreparationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Failed to update application answer:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not update application answer.'
            });
        }
    }

    async function updateFieldHandler(req, res) {
        const parsed = updateFieldBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Valid field and value are required.'
            });
        }

        try {
            const draft = await updateFieldFn(
                req.user.id,
                req.params.jobId,
                parsed.data.field,
                parsed.data.value
            );
            return res.status(200).json({
                success: true,
                draft
            });
        } catch (error) {
            if (error instanceof ApplicationPreparationError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Failed to update application field:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not update application field.'
            });
        }
    }

    async function deleteApplicationDraftHandler(req, res) {
        try {
            const deleted = await deleteDraftFn(req.user.id, req.params.jobId);
            if (!deleted) {
                return res.status(404).json({
                    success: false,
                    message: 'Application draft not found'
                });
            }
            return res.status(200).json({
                success: true,
                message: 'Application draft deleted successfully'
            });
        } catch (error) {
            console.error('Failed to delete application draft:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not delete application draft.'
            });
        }
    }

    return {
        generateApplicationDraft: generateApplicationDraftHandler,
        getApplicationDraft: getApplicationDraftHandler,
        updateAnswer: updateAnswerHandler,
        updateField: updateFieldHandler,
        deleteApplicationDraft: deleteApplicationDraftHandler
    };
}

const defaultController = createApplicationPreparationController();

module.exports = {
    createApplicationPreparationController,
    generateApplicationDraft: defaultController.generateApplicationDraft,
    getApplicationDraft: defaultController.getApplicationDraft,
    updateAnswer: defaultController.updateAnswer,
    updateField: defaultController.updateField,
    deleteApplicationDraft: defaultController.deleteApplicationDraft
};
