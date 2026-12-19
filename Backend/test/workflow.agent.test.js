const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const { WorkflowStateSchema } = require('../src/agents/workflow/workflowState');
const { createInMemoryCheckpointer } = require('../src/agents/workflow/checkpointer');
const { buildApplyMateGraph } = require('../src/agents/workflow/applyMateGraph');
const {
    WorkflowRunnerError,
    sanitizeWorkflowState,
    startWorkflow,
    resumeWorkflow,
    getWorkflowState
} = require('../src/agents/workflow/workflowRunner');
const { createWorkflowController } = require('../src/controllers/workflow.controller');

function createMockServices(overrides = {}) {
    const calls = {
        analyzeResume: 0,
        discoverJobs: 0,
        matchJobs: 0,
        generateAndSaveTailoredResume: 0,
        generateAndSaveApplicationDraft: 0,
        updateUserAnswer: 0
    };

    const services = {
        analyzeResume: async () => {
            calls.analyzeResume += 1;
            return { personalInfo: { fullName: 'Aarav' }, skills: { technical: ['Node.js'] } };
        },
        upsertCandidateProfile: async () => ({
            candidateProfile: { _id: 'prof_1', user: 'user_1', skills: { technical: ['Node.js'] } }
        }),
        candidateProfileModel: {
            async findOne({ user }) {
                return { _id: 'prof_1', user, skills: { technical: ['Node.js'] } };
            }
        },
        discoverJobs: async () => {
            calls.discoverJobs += 1;
            return { listings: [{ fingerprint: 'fp_1' }], errors: [] };
        },
        upsertJobListings: async () => ({ persisted: 1 }),
        jobListingModel: {
            async findById(id) {
                return { _id: id, role: { title: 'Dev' }, company: { name: 'Co' } };
            },
            async find() {
                return [{ _id: 'job_1', role: { title: 'Dev' }, company: { name: 'Co' } }];
            }
        },
        listJobs: async () => ({ jobs: [{ _id: 'job_1' }] }),
        matchJobs: async (_p, jobs) => {
            calls.matchJobs += 1;
            return jobs.map((j) => ({ _id: 'match_1', jobId: String(j._id), score: 85 }));
        },
        upsertMatches: async (_uid, matches) => matches.map((m, idx) => ({ _id: `match_${idx + 1}`, ...m })),
        generateAndSaveTailoredResume: async () => {
            calls.generateAndSaveTailoredResume += 1;
            return { _id: 'tailored_1' };
        },
        generateAndSaveApplicationDraft: async () => {
            calls.generateAndSaveApplicationDraft += 1;
            return { _id: 'draft_1', userInputRequired: [] };
        },
        automateApplication: async () => ({
            status: 'awaiting_approval',
            approvalToken: 'tok_mock',
            filledFields: ['email'],
            unfilledFields: [],
            submission: { _id: 'sub_1', ats: 'greenhouse', status: 'awaiting_approval' }
        }),
        submitApprovedApplication: async () => ({
            _id: 'sub_1',
            status: 'submitted',
            submission: { confirmationId: 'CONF-MOCK' }
        }),
        ...overrides
    };

    const mockRunModel = {
        async findOneAndUpdate() { return {}; }
    };

    return { services, calls, mockRunModel };
}

// --- 1. Schema Tests ---

test('WorkflowStateSchema validates valid state and rejects missing threadId/userId', () => {
    const valid = WorkflowStateSchema.parse({
        threadId: 'thread_1',
        userId: 'user_1',
        jobId: 'job_1',
        currentStep: 'init'
    });
    assert.equal(valid.threadId, 'thread_1');
    assert.throws(() => WorkflowStateSchema.parse({ userId: 'user_1' }));
    assert.throws(() => WorkflowStateSchema.parse({ threadId: 't1' }));
});

// --- 2. Happy Path, Self-Skip & Human Approval Tests ---

test('Graph happy path skips existing profile/discovery, interrupts at humanApproval, and resumes to ready_to_submit', async () => {
    const checkpointer = createInMemoryCheckpointer();
    const graph = buildApplyMateGraph(checkpointer);
    const { services, calls, mockRunModel } = createMockServices();

    const started = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    assert.equal(calls.analyzeResume, 0);
    assert.equal(calls.discoverJobs, 0);
    assert.equal(calls.matchJobs, 1);
    assert.equal(calls.generateAndSaveTailoredResume, 1);
    assert.equal(calls.generateAndSaveApplicationDraft, 1);
    assert.equal(started.state.currentStep, 'human_approval');

    const resumed = await resumeWorkflow(
        started.threadId,
        'user_1',
        { approvalDecision: 'approved', approvalNotes: 'Looks good' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    assert.equal(resumed.state.approvalDecision, 'approved');
    assert.equal(resumed.state.currentStep, 'submission_approval');

    const submitted = await resumeWorkflow(
        started.threadId,
        'user_1',
        { submissionDecision: 'submit' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );
    assert.equal(submitted.state.currentStep, 'completed');
    assert.equal(submitted.state.submission.status, 'submitted');
});

test('Human approval rejection ends workflow cleanly at completed without error', async () => {
    const graph = buildApplyMateGraph(createInMemoryCheckpointer());
    const { services, mockRunModel } = createMockServices();

    const started = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    const rejected = await resumeWorkflow(
        started.threadId,
        'user_1',
        { approvalDecision: 'rejected', approvalNotes: 'Skip this role' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    assert.equal(rejected.state.approvalDecision, 'rejected');
    assert.equal(rejected.state.currentStep, 'completed');
    assert.equal(rejected.state.error, undefined);
});

// --- 3. User Input Interrupt & Resume Tests ---

test('applicationPreparation userInputRequired interrupts at waitForUserInputNode and applies answers on resume', async () => {
    const graph = buildApplyMateGraph(createInMemoryCheckpointer());
    let answerUpdates = 0;
    const { services, mockRunModel } = createMockServices({
        generateAndSaveApplicationDraft: async () => ({
            _id: 'draft_1',
            userInputRequired: [{ questionId: 'q1', question: 'Expected salary?' }]
        })
    });

    const started = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    assert.equal(started.state.currentStep, 'user_input');
    assert.equal(started.state.pendingUserInput.length, 1);

    const afterAnswers = await resumeWorkflow(
        started.threadId,
        'user_1',
        { answers: [{ questionId: 'q1', answer: '$120k' }] },
        { services },
        {
            graph,
            workflowRunModel: mockRunModel,
            updateUserAnswerFn: async () => { answerUpdates += 1; }
        }
    );

    assert.equal(answerUpdates, 1);
    assert.equal(afterAnswers.state.currentStep, 'human_approval');
});

// --- 4. Error Handling & Retry Tests ---

test('resumeIntelligence failure routes to errorNode and retry policy recovers transient failure', async () => {
    // Failure after exhausting maxRetries=1
    const graph1 = buildApplyMateGraph(createInMemoryCheckpointer());
    const failMocks = createMockServices({
        analyzeResume: async () => { throw new Error('Gemini parse failure'); }
    });

    const failed = await startWorkflow(
        'user_1',
        { resumeText: 'Sample resume', jobId: 'job_1' },
        { services: failMocks.services, maxRetries: 1 },
        { graph: graph1, workflowRunModel: failMocks.mockRunModel }
    );

    assert.equal(failed.state.currentStep, 'error');
    assert.equal(failed.state.error.step, 'resume_intelligence');

    // Transient failure once, then succeeds on retry
    let attempts = 0;
    const graph2 = buildApplyMateGraph(createInMemoryCheckpointer());
    const retryMocks = createMockServices({
        analyzeResume: async () => {
            attempts += 1;
            if (attempts === 1) throw new Error('Transient timeout');
            return { personalInfo: { fullName: 'Aarav' }, skills: { technical: ['Node.js'] } };
        }
    });

    const recovered = await startWorkflow(
        'user_1',
        { resumeText: 'Sample resume', jobId: 'job_1' },
        { services: retryMocks.services, maxRetries: 1 },
        { graph: graph2, workflowRunModel: retryMocks.mockRunModel }
    );

    assert.equal(attempts, 2);
    assert.equal(recovered.state.currentStep, 'human_approval');
    assert.equal(recovered.state.retryCount.resume_intelligence, 1);
});

test('jobMatching returning no match above minScore ends in errorNode with threshold message', async () => {
    const graph = buildApplyMateGraph(createInMemoryCheckpointer());
    const { services, mockRunModel } = createMockServices({
        matchJobs: async () => [{ _id: 'm1', jobId: 'job_1', score: 30 }]
    });

    const res = await startWorkflow(
        'user_1',
        { jobId: 'job_1', minScore: 70, artifacts: { candidateProfileId: 'prof_1' } },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    assert.equal(res.state.currentStep, 'error');
    assert.equal(res.state.error.step, 'job_matching');
    assert.match(res.state.error.message, /No job above threshold/);
});

// --- 5. Idempotency, Serialization & Ownership Tests ---

test('startWorkflow on completed thread is idempotent unless force=true, and ownership is enforced', async () => {
    const graph = buildApplyMateGraph(createInMemoryCheckpointer());
    const { services, calls, mockRunModel } = createMockServices();

    const first = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services, threadId: 'fixed_thread_1' },
        { graph, workflowRunModel: mockRunModel }
    );
    await resumeWorkflow(
        first.threadId,
        'user_1',
        { approvalDecision: 'approved' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );
    await resumeWorkflow(
        first.threadId,
        'user_1',
        { submissionDecision: 'submit' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );

    // Second start with same threadId should NOT re-run nodes
    const second = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services, threadId: 'fixed_thread_1' },
        { graph, workflowRunModel: mockRunModel }
    );
    assert.equal(second.idempotentHit, true);
    assert.equal(second.state.currentStep, 'completed');
    assert.equal(calls.matchJobs, 1);

    // Serialization roundtrip check
    const roundtrip = JSON.parse(JSON.stringify(second.state));
    assert.equal(roundtrip.threadId, 'fixed_thread_1');
    assert.equal(roundtrip.artifacts.applicationDraftId, 'draft_1');

    // force=true re-runs
    await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services, threadId: 'fixed_thread_1', force: true },
        { graph, workflowRunModel: mockRunModel }
    );
    assert.equal(calls.matchJobs, 2);

    // Ownership checks
    assert.equal(await getWorkflowState('fixed_thread_1', 'other_user', { graph }), null);
    await assert.rejects(
        () => resumeWorkflow('fixed_thread_1', 'other_user', { approvalDecision: 'approved' }, { services }, { graph }),
        (err) => err instanceof WorkflowRunnerError && err.statusCode === 403
    );
});

// --- 6. API Route & Sanitation Tests ---

test('API routes enforce auth, strip sensitive inputs, enforce ownership, and handle start/resume', async (t) => {
    const app = express();
    app.use(express.json());

    let authUserId = null;
    const auth = (req, res, next) => {
        if (!authUserId) return res.status(401).json({ message: 'Unauthorized' });
        req.user = { id: authUserId };
        next();
    };

    const controller = createWorkflowController({
        startWorkflowFn: async (uid, input) => ({
            threadId: 'th_1',
            state: {
                threadId: 'th_1',
                userId: uid,
                currentStep: 'human_approval',
                input: { resumeText: input.resumeText, selfDescription: input.selfDescription, minScore: 60 },
                artifacts: { applicationDraftId: 'draft_1' }
            }
        }),
        getWorkflowStateFn: async (tid, uid) => (
            tid === 'th_1' && uid === 'user_1'
                ? { threadId: 'th_1', userId: 'user_1', currentStep: 'human_approval', input: { resumeText: 'SECRET' } }
                : null
        ),
        resumeWorkflowFn: async (tid) => ({
            threadId: tid,
            state: { threadId: tid, currentStep: 'ready_to_submit', approvalDecision: 'approved' }
        })
    });

    app.post('/api/agents/workflow/start', auth, controller.startWorkflowHandler);
    app.post('/api/agents/workflow/:threadId/resume', auth, controller.resumeWorkflowHandler);
    app.get('/api/agents/workflow/:threadId', auth, controller.getWorkflowHandler);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Unauthenticated -> 401
    assert.equal((await fetch(`${baseUrl}/api/agents/workflow/start`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/agents/workflow/th_1`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/agents/workflow/th_1/resume`, { method: 'POST' })).status, 401);

    // Authenticated start strips resumeText/selfDescription
    authUserId = 'user_1';
    const startRes = await fetch(`${baseUrl}/api/agents/workflow/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: 'job_1', options: { resumeText: 'PRIVATE_RESUME', selfDescription: 'PRIVATE_SELF', minScore: 60 } })
    });
    const startBody = await startRes.json();
    assert.equal(startRes.status, 200);
    assert.equal(startBody.threadId, 'th_1');
    assert.equal(startBody.state.input.resumeText, undefined);
    assert.equal(startBody.state.input.selfDescription, undefined);
    assert.equal(startBody.state.input.minScore, 60);

    // Resume with approved -> 200
    const resumeRes = await fetch(`${baseUrl}/api/agents/workflow/th_1/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalDecision: 'approved' })
    });
    const resumeBody = await resumeRes.json();
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeBody.state.currentStep, 'ready_to_submit');

    // Cross-user GET -> 404
    authUserId = 'user_2';
    assert.equal((await fetch(`${baseUrl}/api/agents/workflow/th_1`)).status, 404);
    assert.equal(sanitizeWorkflowState({ input: { resumeText: 'x', minScore: 50 } }).input.resumeText, undefined);
});
