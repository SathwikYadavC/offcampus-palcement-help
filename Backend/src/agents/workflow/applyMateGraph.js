const { StateGraph, START, END } = require('@langchain/langgraph');
const { WorkflowAnnotation } = require('./workflowState');
const { MongoCheckpointSaver } = require('./checkpointer');
const { resumeIntelligenceNode } = require('./nodes/resumeIntelligenceNode');
const { jobDiscoveryNode } = require('./nodes/jobDiscoveryNode');
const { jobMatchingNode } = require('./nodes/jobMatchingNode');
const { resumeOptimizationNode } = require('./nodes/resumeOptimizationNode');
const { applicationPreparationNode } = require('./nodes/applicationPreparationNode');
const { waitForUserInputNode } = require('./nodes/waitForUserInputNode');
const { humanApprovalNode } = require('./nodes/humanApprovalNode');
const { submissionNode } = require('./nodes/submissionNode');
const { submissionApprovalNode } = require('./nodes/submissionApprovalNode');
const { submissionVerificationNode } = require('./nodes/submissionVerificationNode');
const { manualActionNode } = require('./nodes/manualActionNode');
const { errorNode } = require('./nodes/errorNode');

function buildApplyMateGraph(checkpointer = null) {
    const graph = new StateGraph(WorkflowAnnotation)
        .addNode('resumeIntelligence', resumeIntelligenceNode)
        .addNode('jobDiscovery', jobDiscoveryNode)
        .addNode('jobMatching', jobMatchingNode)
        .addNode('resumeOptimization', resumeOptimizationNode)
        .addNode('applicationPreparation', applicationPreparationNode)
        .addNode('waitForUserInput', waitForUserInputNode)
        .addNode('humanApproval', humanApprovalNode)
        .addNode('submissionNode', submissionNode)
        .addNode('submissionApproval', submissionApprovalNode)
        .addNode('submissionVerification', submissionVerificationNode)
        .addNode('manualAction', manualActionNode)
        .addNode('errorHandler', errorNode)
        .addEdge(START, 'resumeIntelligence')
        .addConditionalEdges('resumeIntelligence', (state) => (
            !state.error && state.artifacts?.candidateProfileId ? 'jobDiscovery' : 'errorHandler'
        ))
        .addConditionalEdges('jobDiscovery', (state) => (
            state.error ? 'errorHandler' : 'jobMatching'
        ))
        .addConditionalEdges('jobMatching', (state) => (
            !state.error && state.artifacts?.jobMatchId ? 'resumeOptimization' : 'errorHandler'
        ))
        .addConditionalEdges('resumeOptimization', (state) => (
            !state.error && state.artifacts?.tailoredResumeId ? 'applicationPreparation' : 'errorHandler'
        ))
        .addConditionalEdges('applicationPreparation', (state) => {
            if (state.error) return 'errorHandler';
            if (Array.isArray(state.pendingUserInput) && state.pendingUserInput.length > 0) {
                return 'waitForUserInput';
            }
            return 'humanApproval';
        })
        .addEdge('waitForUserInput', 'humanApproval')
        .addConditionalEdges('humanApproval', (state) => (
            state.approvalDecision === 'approved' ? 'submissionNode' : END
        ))
        .addConditionalEdges('submissionNode', (state) => {
            if (state.error) return 'errorHandler';
            if (state.currentStep === 'manual_action_required') return 'manualAction';
            return 'submissionApproval';
        })
        .addConditionalEdges('submissionApproval', (state) => {
            if (state.error) return 'errorHandler';
            if (state.submission?.status === 'aborted') return END;
            return 'submissionVerification';
        })
        .addEdge('submissionVerification', END)
        .addEdge('manualAction', END)
        .addEdge('errorHandler', END);

    return checkpointer ? graph.compile({ checkpointer }) : graph.compile();
}

let singletonGraph = null;

function getCompiledGraph(checkpointer = null) {
    if (checkpointer) {
        return buildApplyMateGraph(checkpointer);
    }
    if (!singletonGraph) {
        singletonGraph = buildApplyMateGraph(new MongoCheckpointSaver());
    }
    return singletonGraph;
}

module.exports = {
    buildApplyMateGraph,
    getCompiledGraph
};
