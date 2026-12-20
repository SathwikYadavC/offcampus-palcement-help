const express = require('express');
const { requireAdmin } = require('../middlewares/auth.middleware');
const adminJobController = require('../controllers/adminJob.controller');

const adminJobRouter = express.Router();

/**
 * @route POST /api/admin/whatsapp/ingest
 * @description Ingest WhatsApp job messages and suggest matching users.
 * @access Admin
 */
adminJobRouter.post('/whatsapp/ingest', requireAdmin, adminJobController.ingestWhatsapp);

/**
 * @route GET /api/admin/whatsapp/suggestions
 * @description List job-to-user suggestions generated from admin-ingested jobs.
 * @access Admin
 */
adminJobRouter.get('/whatsapp/suggestions', requireAdmin, adminJobController.listJobSuggestions);

/**
 * @route PATCH /api/admin/whatsapp/suggestions/:id
 * @description Update a suggestion status (new/sent/dismissed).
 * @access Admin
 */
adminJobRouter.patch('/whatsapp/suggestions/:id', requireAdmin, adminJobController.updateSuggestion);

module.exports = adminJobRouter;
