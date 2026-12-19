const crypto = require('node:crypto');
const { Command } = require('@langchain/langgraph');
const { getCompiledGraph } = require('./applyMateGraph');
const WorkflowRunModel = require('../../models/workflowRun.model');
const { emitEvent } = require('../../adapters/notification.adapter');
const {
    updateUserAnswer,
    updateUserFieldValue
} = require('../../services/applicationPreparation.service');

class WorkflowRunnerError extends Error {
    constructor(message, statusCode = 500, code = 'WORKFLOW_ERROR') {
        super(message);
        this.name = 'WorkflowRunnerError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

function deriveRunStatus(state) {
    const step = state?.currentStep;
    if (step === 'error') return 'error';
    if (step === 'user_input') return 'awaiting_user_input';
    if (step === 'human_approval') return 'awaiting_approval';
    if (step === 'ready_to_submit' || step === 'completed') return 'completed';
    return 'running';
}

function isTerminalStep(step) {
    return step === 'ready_to_submit' || step === 'completed' || step === 'error';
}

function sanitizeWorkflowState(state) {
    if (!state || typeof state !== 'object') return state;
    const { input, submission, ...rest } = state;
    let sanitizedInput;
    if (input && typeof input === 'object') {
        const { resumeText: _r, selfDescription: _s, ...safeInput } = input;
        sanitizedInput = safeInput;
    }
    let sanitizedSubmission;
    if (submission && typeof submission === 'object') {
        const { approvalToken: _tok, ...safeSubmission } = submission;
        sanitizedSubmission = safeSubmission;
    }
    return {
        ...rest,
        ...(sanitizedInput ? { input: sanitizedInput } : {}),
        ...(sanitizedSubmission ? { submission: sanitizedSubmission } : {})
    };
}

async function syncRunSummary(threadId, userId, state, workflowRunModel = WorkflowRunModel) {
    if (!workflowRunModel || typeof workflowRunModel.findOneAndUpdate !== 'function') {
        return;
    }
    const status = deriveRunStatus(state);
    await workflowRunModel.findOneAndUpdate(
        { threadId },
        {
            threadId,
            userId,
            jobId: state.jobId || null,
            currentStep: state.currentStep || 'init',
            status
        },
        { upsert: true, new: true }
    );
    if (status === 'completed' && state.submission?.status === 'submitted') {
        try {
            await emitEvent('workflow.completed', {
                threadId,
                userId: String(userId),
                jobId: state.jobId ? String(state.jobId) : null,
                submissionId: state.submission?.submissionId ? String(state.submission.submissionId) : null,
                status
            });
        } catch (err) {
            console.error('Notification emit failed:', err.message);
        }
    } else if (status === 'error') {
        try {
            await emitEvent('workflow.error', {
                threadId,
                userId: String(userId),
                jobId: state.jobId ? String(state.jobId) : null,
                currentStep: state.currentStep || 'error',
                errors: Array.isArray(state.errors) ? state.errors : []
            });
        } catch (err) {
            console.error('Notification emit failed:', err.message);
        }
    }
}

async function readSnapshotState(graph, threadId) {
    const snapshot = await graph.getState({ configurable: { thread_id: threadId } });
    if (!snapshot || !snapshot.values || !snapshot.values.threadId) {
        return null;
    }
    const nextNodes = Array.isArray(snapshot.next) ? snapshot.next : [];
    const values = { ...snapshot.values };
    if (nextNodes.includes('waitForUserInput')) {
        values.currentStep = 'user_input';
    } else if (nextNodes.includes('humanApproval')) {
        values.currentStep = 'human_approval';
    } else if (nextNodes.includes('submissionApproval')) {
        values.currentStep = 'submission_approval';
    }
    return values;
}

async function startWorkflow(
    userId,
    input = {},
    options = {},
    {
        graph = null,
        workflowRunModel = WorkflowRunModel
    } = {}
) {
    if (!userId) {
        throw new WorkflowRunnerError('userId is required to start a workflow.', 400, 'MISSING_USER_ID');
    }

    const compiled = graph || getCompiledGraph(options.checkpointer);
    const threadId = options.threadId || crypto.randomUUID();

    // Idempotency: if threadId already completed and force !== true, return checkpointed terminal state
    if (!options.force) {
        const existingState = await readSnapshotState(compiled, threadId);
        if (existingState) {
            if (String(existingState.userId) !== String(userId)) {
                throw new WorkflowRunnerError('Forbidden: workflow belongs to another user.', 403, 'FORBIDDEN');
            }
            if (isTerminalStep(existingState.currentStep)) {
                return { threadId, state: existingState, idempotentHit: true };
            }
        }
    }

    const initialState = {
        threadId,
        userId: String(userId),
        ...(input.jobId ? { jobId: String(input.jobId) } : {}),
        input: {
            ...(input.resumeText ? { resumeText: input.resumeText } : {}),
            ...(input.selfDescription ? { selfDescription: input.selfDescription } : {}),
            ...(input.jobSources ? { jobSources: input.jobSources } : {}),
            ...(input.jobIds ? { jobIds: input.jobIds } : {}),
            ...(input.minScore !== undefined ? { minScore: input.minScore } : {}),
            ...(input.preferences ? { preferences: input.preferences } : {})
        },
        ...(input.artifacts ? { artifacts: input.artifacts } : {}),
        currentStep: 'init',
        metadata: {
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            attemptCount: 0,
            maxRetries: options.maxRetries ?? 1,
            version: '1.0.0'
        }
    };

    const config = {
        configurable: {
            thread_id: threadId,
            ...(options.services ? { services: options.services } : {})
        }
    };

    await compiled.invoke(initialState, config);
    const state = (await readSnapshotState(compiled, threadId)) || initialState;
    await syncRunSummary(threadId, userId, state, workflowRunModel);

    return { threadId, state };
}

async function resumeWorkflow(
    threadId,
    userId,
    resumeInput = {},
    options = {},
    {
        graph = null,
        workflowRunModel = WorkflowRunModel,
        updateUserAnswerFn = updateUserAnswer,
        updateUserFieldValueFn = updateUserFieldValue
    } = {}
) {
    const compiled = graph || getCompiledGraph(options.checkpointer);
    const currentState = await readSnapshotState(compiled, threadId);

    if (!currentState) {
        throw new WorkflowRunnerError('Workflow not found.', 404, 'WORKFLOW_NOT_FOUND');
    }
    if (String(currentState.userId) !== String(userId)) {
        throw new WorkflowRunnerError('Forbidden: workflow belongs to another user.', 403, 'FORBIDDEN');
    }

    if (currentState.currentStep === 'user_input') {
        const jobId = currentState.jobId;
        if (Array.isArray(resumeInput.answers)) {
            for (const item of resumeInput.answers) {
                await updateUserAnswerFn(userId, jobId, item.questionId, item.answer);
            }
        }
        if (Array.isArray(resumeInput.fieldValues)) {
            for (const item of resumeInput.fieldValues) {
                await updateUserFieldValueFn(userId, jobId, item.field, item.value);
            }
        }
    }

    const config = {
        configurable: {
            thread_id: threadId,
            ...(options.services ? { services: options.services } : {})
        }
    };

    await compiled.invoke(new Command({ resume: resumeInput }), config);
    const updatedState = await readSnapshotState(compiled, threadId);
    await syncRunSummary(threadId, userId, updatedState, workflowRunModel);

    return { threadId, state: updatedState };
}

async function getWorkflowState(
    threadId,
    userId,
    { graph = null, checkpointer = null } = {}
) {
    const compiled = graph || getCompiledGraph(checkpointer);
    const state = await readSnapshotState(compiled, threadId);
    if (!state || String(state.userId) !== String(userId)) {
        return null;
    }
    return state;
}

async function listWorkflows(
    userId,
    { page = 1, limit = 20 } = {},
    { workflowRunModel = WorkflowRunModel } = {}
) {
    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const skip = (safePage - 1) * safeLimit;

    const [runs, total] = await Promise.all([
        workflowRunModel.find({ userId }).sort({ updatedAt: -1 }).skip(skip).limit(safeLimit),
        workflowRunModel.countDocuments({ userId })
    ]);

    return {
        workflows: runs,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit)
        }
    };
}

async function cancelWorkflow(
    threadId,
    userId,
    { graph = null, workflowRunModel = WorkflowRunModel, checkpointer = null } = {}
) {
    const compiled = graph || getCompiledGraph(checkpointer);
    const state = await readSnapshotState(compiled, threadId);
    if (!state || String(state.userId) !== String(userId)) {
        throw new WorkflowRunnerError('Workflow not found.', 404, 'WORKFLOW_NOT_FOUND');
    }

    await compiled.updateState(
        { configurable: { thread_id: threadId } },
        {
            currentStep: 'completed',
            approvalNotes: 'Cancelled by user'
        }
    );
    const updated = await readSnapshotState(compiled, threadId);
    await syncRunSummary(threadId, userId, updated, workflowRunModel);
    return { threadId, state: updated };
}

module.exports = {
    WorkflowRunnerError,
    sanitizeWorkflowState,
    startWorkflow,
    resumeWorkflow,
    getWorkflowState,
    listWorkflows,
    cancelWorkflow
};
