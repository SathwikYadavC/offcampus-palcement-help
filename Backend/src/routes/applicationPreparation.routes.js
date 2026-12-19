const express = require('express');
const authMiddleware = require('../middlewares/auth.middleware');
const applicationPreparationController = require('../controllers/applicationPreparation.controller');

const applicationPreparationRouter = express.Router();

applicationPreparationRouter.post(
    '/generate',
    authMiddleware.authUser,
    applicationPreparationController.generateApplicationDraft
);

applicationPreparationRouter.get(
    '/:jobId',
    authMiddleware.authUser,
    applicationPreparationController.getApplicationDraft
);

applicationPreparationRouter.patch(
    '/:jobId/answer',
    authMiddleware.authUser,
    applicationPreparationController.updateAnswer
);

applicationPreparationRouter.patch(
    '/:jobId/field',
    authMiddleware.authUser,
    applicationPreparationController.updateField
);

applicationPreparationRouter.delete(
    '/:jobId',
    authMiddleware.authUser,
    applicationPreparationController.deleteApplicationDraft
);

module.exports = applicationPreparationRouter;
