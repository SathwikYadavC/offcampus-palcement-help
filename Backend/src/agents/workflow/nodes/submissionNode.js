const { automateApplication } = require('../../applicationAutomation.agent');

async function submissionNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};
    const automateFn = services.automateApplication || automateApplication;

    try {
        const result = await automateFn(state.userId, state.jobId);
        const sub = result.submission || {};

        if (result.status === 'manual_action_required') {
            return {
                currentStep: 'manual_action_required',
                submission: {
                    submissionId: String(sub._id || sub.id || 'sub_1'),
                    ats: sub.ats,
                    status: 'manual_action_required',
                    blockers: sub.detection
                },
                steps: [{
                    step: 'submission',
                    status: 'succeeded',
                    startedAt,
                    finishedAt: new Date().toISOString()
                }]
            };
        }

        return {
            currentStep: 'submission_approval',
            submission: {
                submissionId: String(sub._id || sub.id || 'sub_1'),
                ats: sub.ats,
                status: result.status || 'awaiting_approval',
                approvalToken: result.approvalToken || sub.approvalToken,
                filledFields: result.filledFields || sub.filledFields || [],
                unfilledFields: result.unfilledFields || sub.unfilledFields || []
            },
            steps: [{
                step: 'submission',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            error: {
                step: 'submission',
                message: err.message || 'Application automation failed',
                code: err.code || 'AUTOMATION_ERROR'
            },
            steps: [{
                step: 'submission',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { submissionNode };
