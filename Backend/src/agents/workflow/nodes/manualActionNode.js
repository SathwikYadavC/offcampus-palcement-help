async function manualActionNode(state) {
    const startedAt = new Date().toISOString();
    return {
        currentStep: 'manual_action_required',
        steps: [{
            step: 'manual_action',
            status: 'succeeded',
            startedAt,
            finishedAt: new Date().toISOString()
        }]
    };
}

module.exports = { manualActionNode };
