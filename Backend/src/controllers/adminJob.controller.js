const { z } = require('zod');
const {
    AdminJobError,
    ingestWhatsappMessages,
    listSuggestions,
    listUserSuggestions,
    updateSuggestionStatus
} = require('../services/adminJob.service');

const statusParamSchema = z.object({
    status: z.enum(['new', 'sent', 'dismissed']).optional()
});

function createAdminJobController({
    ingestFn = ingestWhatsappMessages,
    listSuggestionsFn = listSuggestions,
    listUserSuggestionsFn = listUserSuggestions,
    updateStatusFn = updateSuggestionStatus
} = {}) {
    async function ingestWhatsapp(req, res) {
        try {
            const result = await ingestFn(req.body ?? {});
            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            if (error instanceof AdminJobError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message,
                    code: error.code
                });
            }
            console.error('Admin WhatsApp ingest failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not ingest WhatsApp job messages.'
            });
        }
    }

    async function listJobSuggestions(req, res) {
        try {
            const parsedQuery = statusParamSchema.safeParse(req.query ?? {});
            if (!parsedQuery.success) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid suggestion filters.'
                });
            }

            const result = await listSuggestionsFn({
                ...parsedQuery.data,
                minScore: req.query?.minScore,
                page: req.query?.page,
                limit: req.query?.limit
            });

            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            if (error instanceof AdminJobError) {
                return res.status(error.statusCode).json({ success: false, message: error.message });
            }
            console.error('Failed to list job suggestions:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load job suggestions.'
            });
        }
    }

    async function listMySuggestions(req, res) {
        try {
            const result = await listUserSuggestionsFn(req.user.id, {
                page: req.query?.page,
                limit: req.query?.limit
            });
            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            if (error instanceof AdminJobError) {
                return res.status(error.statusCode).json({ success: false, message: error.message });
            }
            console.error('Failed to list user job suggestions:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load your suggested jobs.'
            });
        }
    }

    async function updateSuggestion(req, res) {
        const parsedStatus = z.enum(['new', 'sent', 'dismissed']).safeParse(req.body?.status);
        if (!parsedStatus.success) {
            return res.status(400).json({
                success: false,
                message: 'Status must be new, sent, or dismissed.'
            });
        }

        try {
            const updated = await updateStatusFn(req.params.id, parsedStatus.data);
            if (!updated) {
                return res.status(404).json({
                    success: false,
                    message: 'Job suggestion not found.'
                });
            }
            return res.status(200).json({
                success: true,
                suggestion: updated
            });
        } catch (error) {
            if (error instanceof AdminJobError) {
                return res.status(error.statusCode).json({ success: false, message: error.message });
            }
            console.error('Failed to update job suggestion:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not update job suggestion.'
            });
        }
    }

    return {
        ingestWhatsapp,
        listJobSuggestions,
        listMySuggestions,
        updateSuggestion
    };
}

const defaultController = createAdminJobController();

module.exports = {
    createAdminJobController,
    ingestWhatsapp: defaultController.ingestWhatsapp,
    listJobSuggestions: defaultController.listJobSuggestions,
    listMySuggestions: defaultController.listMySuggestions,
    updateSuggestion: defaultController.updateSuggestion
};
