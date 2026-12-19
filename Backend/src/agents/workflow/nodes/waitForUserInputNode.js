const { interrupt } = require('@langchain/langgraph');

async function waitForUserInputNode(state) {
    const startedAt = new Date().toISOString();

    const resumeInput = interrupt({
        step: 'user_input',
        jobId: state.jobId,
        pendingUserInput: state.pendingUserInput
    });

    return {
        pendingUserInput: [],
        currentStep: 'human_approval',
        steps: [{
            step: 'user_input',
            status: 'succeeded',
            startedAt,
            finishedAt: new Date().toISOString(),
            ...(resumeInput?.cancelled ? { error: 'Cancelled by user' } : {})
        }]
    };
}

module.exports = { waitForUserInputNode };
