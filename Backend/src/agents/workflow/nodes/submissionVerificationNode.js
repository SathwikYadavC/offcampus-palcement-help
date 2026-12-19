async function submissionVerificationNode(state) {
    const startedAt = new Date().toISOString();
    const subStatus = state.submission?.status;

    if (subStatus === 'submitted') {
        return {
            currentStep: 'completed',
            error: undefined,
            steps: [{
                step: 'submission_verification',
                status: 'succeeded',
                startedAt,
                finishedAt: new Date().toISOString()
            }]
        };
    }

    return {
        currentStep: 'failed',
        error: state.error || {
            step: 'submission_verification',
            message: 'Submission could not be verified.',
            code: 'SUBMISSION_UNVERIFIED'
        },
        steps: [{
            step: 'submission_verification',
            status: 'failed',
            startedAt,
            finishedAt: new Date().toISOString(),
            error: 'Submission unverified'
        }]
    };
}

module.exports = { submissionVerificationNode };
