const { interrupt } = require('@langchain/langgraph');
const { submitApprovedApplication } = require('../../applicationAutomation.agent');

async function submissionApprovalNode(state, config) {
    const startedAt = new Date().toISOString();
    const services = config?.configurable?.services || {};
    const submitFn = services.submitApprovedApplication || submitApprovedApplication;

    const decision = interrupt({
        step: 'submission_approval',
        jobId: state.jobId,
        submission: {
            submissionId: state.submission?.submissionId,
            ats: state.submission?.ats,
            filledFields: state.submission?.filledFields,
            unfilledFields: state.submission?.unfilledFields
        }
    });

    if (decision?.submissionDecision !== 'submit') {
        return {
            currentStep: 'completed',
            approvalNotes: decision?.approvalNotes || 'Submission aborted by user',
            submission: {
                ...(state.submission || {}),
                status: 'aborted',
                approvalToken: undefined
            },
            steps: [{
                step: 'submission_approval',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    }

    try {
        const token = state.submission?.approvalToken;
        const resultSub = await submitFn(state.userId, state.jobId, token);

        return {
            currentStep: 'submission_verification',
            submission: {
                ...(state.submission || {}),
                status: resultSub.status,
                approvalToken: undefined,
                confirmation: resultSub.submission,
                blockers: resultSub.detection
            },
            ...(resultSub.status === 'failed' ? {
                error: {
                    step: 'submission_approval',
                    message: resultSub.error?.message || 'Submission failed',
                    code: resultSub.error?.code
                }
            } : {}),
            steps: [{
                step: 'submission_approval',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    } catch (err) {
        return {
            currentStep: 'error',
            submission: {
                ...(state.submission || {}),
                status: err.code === 'SAFETY_BLOCK' ? 'manual_action_required' : 'failed',
                approvalToken: undefined
            },
            error: {
                step: 'submission_approval',
                message: err.message || 'Approved submission failed',
                code: err.code || 'SUBMISSION_ERROR'
            },
            steps: [{
                step: 'submission_approval',
                status: 'failed',
                startedAt,
                finishedAt: new Date().toISOString(),
                error: err.message
            }]
        };
    }
}

module.exports = { submissionApprovalNode };
