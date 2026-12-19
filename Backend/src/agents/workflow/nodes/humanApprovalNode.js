const { interrupt } = require('@langchain/langgraph');

async function humanApprovalNode(state) {
    const startedAt = new Date().toISOString();

    const decision = interrupt({
        step: 'human_approval',
        jobId: state.jobId,
        artifacts: state.artifacts
    });

    const approved = decision?.approvalDecision === 'approved';
    const approvalDecision = approved ? 'approved' : 'rejected';

    return {
        approvalDecision,
        approvalNotes: decision?.approvalNotes,
        currentStep: approved ? 'ready_to_submit' : 'completed',
        error: undefined,
        steps: [{
            step: 'human_approval',
            status: 'succeeded',
            startedAt,
            finishedAt: new Date().toISOString()
        }]
    };
}

module.exports = { humanApprovalNode };
