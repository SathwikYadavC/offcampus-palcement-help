const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const { createInMemoryCheckpointer } = require('../src/agents/workflow/checkpointer');
const { buildApplyMateGraph } = require('../src/agents/workflow/applyMateGraph');
const { startWorkflow, resumeWorkflow } = require('../src/agents/workflow/workflowRunner');
const { createWorkflowController } = require('../src/controllers/workflow.controller');
const { matchJobs } = require('../src/agents/jobMatching.agent');
const { optimizeResume } = require('../src/agents/resumeOptimization.agent');
const { buildApplicationDraft } = require('../src/agents/applicationPreparation.agent');

test('End-to-end workflow: start -> match -> optimize -> prepare -> Gate 1 -> form-prep -> Gate 2 -> submit + duplicate prevention', async (t) => {
    const checkpointer = createInMemoryCheckpointer();
    const graph = buildApplyMateGraph(checkpointer);
    const submittedPairs = new Set();
    let submitExternalCalls = 0;

    const mockProfile = {
        _id: 'prof_1',
        user: 'user_1',
        personalInfo: {
            fullName: 'Aarav Sharma',
            email: 'aarav@example.com',
            phone: '+91-9876543210',
            location: 'Bengaluru, India',
            linkedin: 'https://linkedin.com/in/aarav',
            github: null,
            portfolio: null
        },
        summary: 'Backend developer skilled in Node.js and Express.',
        skills: { technical: ['JavaScript', 'Node.js', 'Express'], soft: [], tools: ['MongoDB'], languages: ['English'] },
        experience: [{ company: 'Acme Tech', role: 'Backend Intern', startDate: '2024-01', endDate: '2024-06', description: ['Built APIs'], technologies: ['Node.js'] }],
        education: [{ institution: 'NIT Karnataka', degree: 'B.Tech', fieldOfStudy: 'CS', startYear: 2021, graduationYear: 2025 }],
        projects: [],
        certifications: []
    };

    const mockJob = {
        _id: 'job_1',
        role: { title: 'Backend Engineer' },
        company: { name: 'Greenhouse Demo' },
        location: { city: 'Bengaluru', country: 'India', remote: true },
        experienceLevel: 'intern',
        applyUrl: 'https://boards.greenhouse.io/demo/jobs/1',
        skills: { required: ['node.js', 'express'], preferred: ['mongodb'], extractionSource: 'deterministic' },
        description: { raw: 'Build Node.js and Express services.' }
    };

    const mockAi = {
        interactions: {
            async create(params) {
                const text = String(params.input || '');
                if (text.includes('1-3 sentence explanation')) {
                    return { output_text: JSON.stringify({ explanation: 'Matches on node.js, express, and mongodb.' }) };
                }
                if (text.includes('Resume Optimization Agent')) {
                    return {
                        output_text: JSON.stringify({
                            summary: 'Backend developer experienced in Node.js and Express.',
                            skills: mockProfile.skills,
                            experience: [{ ...mockProfile.experience[0], highlights: ['Built Node.js APIs'] }],
                            education: mockProfile.education,
                            projects: [],
                            certifications: []
                        })
                    };
                }
                return {
                    output_text: JSON.stringify({
                        greeting: 'Dear Hiring Manager,',
                        body: ['I build backend services using Node.js and Express at Acme Tech.'],
                        closing: 'Sincerely,',
                        signature: 'Aarav Sharma'
                    })
                };
            }
        }
    };

    const services = {
        candidateProfileModel: { async findOne() { return mockProfile; } },
        jobListingModel: {
            async findById() { return mockJob; },
            async find() { return [mockJob]; }
        },
        listJobs: async () => ({ jobs: [mockJob] }),
        matchJobs: async (p, jobs, prefs) => matchJobs(p, jobs, prefs, mockAi),
        upsertMatches: async (_u, matches) => matches.map((m, i) => ({ _id: `match_${i + 1}`, ...m })),
        generateAndSaveTailoredResume: async () => {
            const tr = await optimizeResume(mockProfile, mockJob, { _id: 'match_1', score: 92, jobSkillsSource: 'deterministic' }, mockAi);
            return { _id: 'tr_1', ...tr };
        },
        generateAndSaveApplicationDraft: async () => {
            const draft = await buildApplicationDraft(mockProfile, mockJob, { _id: 'match_1', score: 92, jobSkillsSource: 'deterministic' }, { _id: 'tr_1', pdf: { path: 'uploads/tr_1.pdf' } }, {}, mockAi);
            return { _id: 'draft_1', ...draft, userInputRequired: [] };
        },
        automateApplication: async (uid, jid) => {
            if (submittedPairs.has(`${uid}:${jid}`)) {
                const err = new Error('Application has already been submitted for this job.');
                err.code = 'DUPLICATE_SUBMISSION';
                throw err;
            }
            return {
                status: 'awaiting_approval',
                approvalToken: 'e2e_token_1',
                filledFields: ['email', 'fullName'],
                unfilledFields: [],
                submission: { _id: 'sub_1', ats: 'greenhouse', status: 'awaiting_approval' }
            };
        },
        submitApprovedApplication: async (uid, jid) => {
            if (submittedPairs.has(`${uid}:${jid}`)) {
                const err = new Error('Duplicate submission');
                err.code = 'DUPLICATE_SUBMISSION';
                throw err;
            }
            submittedPairs.add(`${uid}:${jid}`);
            submitExternalCalls += 1;
            return {
                _id: 'sub_1',
                status: 'submitted',
                submission: { confirmationId: 'E2E-CONF-1' }
            };
        }
    };

    const mockRunModel = { async findOneAndUpdate() { return {}; } };

    const app = express();
    app.use(express.json());
    const auth = (req, _res, next) => { req.user = { id: 'user_1' }; next(); };
    const controller = createWorkflowController({
        startWorkflowFn: (uid, input, opts) => startWorkflow(uid, input, { ...opts, services }, { graph, workflowRunModel: mockRunModel }),
        resumeWorkflowFn: (tid, uid, body, opts) => resumeWorkflow(tid, uid, body, { ...opts, services }, { graph, workflowRunModel: mockRunModel })
    });
    app.post('/api/agents/workflow/start', auth, controller.startWorkflowHandler);
    app.post('/api/agents/workflow/:threadId/resume', auth, controller.resumeWorkflowHandler);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Start workflow -> interrupts at Gate 1 (human_approval)
    const startRes = await fetch(`${baseUrl}/api/agents/workflow/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: 'job_1' })
    });
    const startBody = await startRes.json();
    assert.equal(startRes.status, 200);
    assert.equal(startBody.state.currentStep, 'human_approval');
    assert.ok(startBody.state.artifacts.candidateProfileId);
    assert.ok(startBody.state.artifacts.jobMatchId);
    assert.ok(startBody.state.artifacts.tailoredResumeId);
    assert.ok(startBody.state.artifacts.applicationDraftId);

    // 2. Gate 1 approved -> interrupts at Gate 2 (submission_approval)
    const gate1Res = await fetch(`${baseUrl}/api/agents/workflow/${startBody.threadId}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalDecision: 'approved' })
    });
    const gate1Body = await gate1Res.json();
    assert.equal(gate1Res.status, 200);
    assert.equal(gate1Body.state.currentStep, 'submission_approval');

    // 3. Gate 2 submit -> completed + submitted
    const gate2Res = await fetch(`${baseUrl}/api/agents/workflow/${startBody.threadId}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionDecision: 'submit' })
    });
    const gate2Body = await gate2Res.json();
    assert.equal(gate2Res.status, 200);
    assert.equal(gate2Body.state.currentStep, 'completed');
    assert.equal(gate2Body.state.submission.status, 'submitted');
    assert.equal(submitExternalCalls, 1);

    // 4. Duplicate attempt for same (user_1, job_1) -> duplicate check triggers, submitExternalCalls stays 1
    const dupStartRes = await fetch(`${baseUrl}/api/agents/workflow/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: 'job_1' })
    });
    const dupStartBody = await dupStartRes.json();
    const dupGate1Res = await fetch(`${baseUrl}/api/agents/workflow/${dupStartBody.threadId}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalDecision: 'approved' })
    });
    const dupGate1Body = await dupGate1Res.json();
    assert.equal(dupGate1Body.state.currentStep, 'error');
    assert.equal(dupGate1Body.state.error.code, 'DUPLICATE_SUBMISSION');
    assert.equal(submitExternalCalls, 1);
});
