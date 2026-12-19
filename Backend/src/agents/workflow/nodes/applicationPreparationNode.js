const { generateAndSaveApplicationDraft } = require('../../../services/applicationPreparation.service');

async function applicationPreparationNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};
    const prepareFn = services.generateAndSaveApplicationDraft || generateAndSaveApplicationDraft;

    try {
        const draft = await prepareFn(state.userId, state.jobId, {
            useMatch: Boolean(state.artifacts?.jobMatchId),
            useTailoredResume: Boolean(state.artifacts?.tailoredResumeId)
        });

        const pendingUserInput = Array.isArray(draft.userInputRequired) ? draft.userInputRequired : [];
        const nextStep = pendingUserInput.length > 0 ? 'user_input' : 'human_approval';

        return {
            artifacts: { applicationDraftId: String(draft._id || draft.id || 'draft_1') },
            pendingUserInput,
            currentStep: nextStep,
            steps: [{
                step: 'application_preparation',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            error: {
                step: 'application_preparation',
                message: err.message || 'Application preparation failed',
                code: err.code || 'APPLICATION_PREPARATION_ERROR'
            },
            steps: [{
                step: 'application_preparation',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { applicationPreparationNode };
