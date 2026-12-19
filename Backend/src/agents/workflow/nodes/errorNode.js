async function errorNode(state) {
    const startedAt = new Date().toISOString();
    return {
        currentStep: 'error',
        error: state.error || {
            step: 'unknown',
            message: 'Workflow ended in error state'
        },
        steps: [{
            step: 'error',
            status: 'failed',
            startedAt,
            finishedAt: new Date().toISOString(),
            error: state.error?.message || 'Workflow error'
        }]
    };
}

module.exports = { errorNode };
