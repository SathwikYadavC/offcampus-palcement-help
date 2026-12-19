const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const express = require('express');
const { chromium } = require('playwright');

const { detectAts } = require('../src/agents/automation/atsDetector');
const { detectSafetyBlockers } = require('../src/agents/automation/safetyDetector');
const greenhouseAdapter = require('../src/agents/automation/adapters/greenhouse.adapter');
const leverAdapter = require('../src/agents/automation/adapters/lever.adapter');
const workdayAdapter = require('../src/agents/automation/adapters/workday.adapter');
const ashbyAdapter = require('../src/agents/automation/adapters/ashby.adapter');
const smartrecruitersAdapter = require('../src/agents/automation/adapters/smartrecruiters.adapter');
const genericAdapter = require('../src/agents/automation/adapters/generic.adapter');
const {
    ApplicationAutomationError,
    launchBrowser,
    automateApplication,
    submitApprovedApplication
} = require('../src/agents/applicationAutomation.agent');
const { createApplicationAutomationController } = require('../src/controllers/applicationAutomation.controller');
const { getSubmissionScreenshot } = require('../src/services/applicationAutomation.service');
const ApplicationSubmissionModel = require('../src/models/applicationSubmission.model');
const { createInMemoryCheckpointer } = require('../src/agents/workflow/checkpointer');
const { buildApplyMateGraph } = require('../src/agents/workflow/applyMateGraph');
const { startWorkflow, resumeWorkflow } = require('../src/agents/workflow/workflowRunner');

const FIXTURES_DIR = path.join(__dirname, 'fixtures');
const readFixture = (name) => fs.readFileSync(path.join(FIXTURES_DIR, name), 'utf8');

const activeBrowsers = new Set();
async function launchTrackedBrowser() {
    const { browser } = await launchBrowser({ headless: true });
    activeBrowsers.add(browser);
    return browser;
}

test.afterEach(async () => {
    for (const browser of activeBrowsers) {
        if (browser.isConnected()) {
            await browser.close();
        }
        activeBrowsers.delete(browser);
    }
    assert.equal(activeBrowsers.size, 0);
});

function buildDraftFixture(status = 'ready_for_review') {
    return {
        _id: 'draft_1',
        userId: 'user_1',
        jobId: 'job_1',
        status,
        formFieldMapping: [
            { field: 'fullName', label: 'Full Name', value: 'Aarav Sharma', source: 'profile', requiresUserInput: false },
            { field: 'firstName', label: 'First Name', value: 'Aarav', source: 'profile', requiresUserInput: false },
            { field: 'lastName', label: 'Last Name', value: 'Sharma', source: 'profile', requiresUserInput: false },
            { field: 'email', label: 'Email', value: 'aarav@example.com', source: 'profile', requiresUserInput: false },
            { field: 'phone', label: 'Phone', value: '+91-9876543210', source: 'profile', requiresUserInput: false },
            { field: 'linkedIn', label: 'LinkedIn', value: 'https://linkedin.com/in/aarav', source: 'profile', requiresUserInput: false },
            { field: 'coverLetter', label: 'Cover Letter', value: 'Excited to apply for this backend role.', source: 'application_draft', requiresUserInput: false }
        ]
    };
}

function createSubmissionModelMock(initialRecords = []) {
    const records = [...initialRecords];
    return {
        records,
        async findOne(query) {
            const matches = records.filter((r) => Object.entries(query).every(([k, v]) => r[k] === v));
            if (matches.length === 0) return null;
            return matches[matches.length - 1];
        },
        find(query) {
            const matches = records.filter((r) => Object.entries(query).every(([k, v]) => r[k] === v));
            return {
                sort() { return this; },
                limit(n) { return Promise.resolve(matches.slice(0, n)); }
            };
        },
        async create(doc) {
            const rec = {
                _id: `sub_${records.length + 1}`,
                screenshots: [],
                ...doc,
                async save() {
                    if (this.status === 'submitted') {
                        const dup = records.find(
                            (r) => r !== this && r.userId === this.userId && r.jobId === this.jobId && r.status === 'submitted'
                        );
                        if (dup) {
                            const err = new Error('E11000 duplicate key error');
                            err.code = 11000;
                            throw err;
                        }
                    }
                    return this;
                }
            };
            records.push(rec);
            return rec;
        }
    };
}

// --- 1. detectAts Pure Tests ---

test('detectAts identifies Greenhouse, Lever, Workday, generic, and unknown', () => {
    assert.equal(detectAts('https://boards.greenhouse.io/acme/jobs/123').ats, 'greenhouse');
    assert.equal(detectAts('https://jobs.lever.co/acme/456').ats, 'lever');
    assert.equal(detectAts('https://acme.wd1.myworkdayjobs.com/en-US/Careers').ats, 'workday');
    assert.equal(detectAts('https://careers.acme.com/apply', '<form><input type="email"/></form>').ats, 'generic');
    assert.equal(detectAts('https://careers.acme.com/about', '<div>Hello world</div>').ats, 'unknown');
});

// --- 2. detectSafetyBlockers Pure Tests ---

test('detectSafetyBlockers detects CAPTCHA, OTP, login wall, anti-bot, ambiguous verify, and clean form', () => {
    assert.equal(detectSafetyBlockers(readFixture('captcha.html'), 'https://example.com').blockers.captcha, true);
    assert.equal(detectSafetyBlockers('<input autocomplete="one-time-code" />', 'https://example.com').blockers.otp, true);
    assert.equal(detectSafetyBlockers('<form><input type="password"/><button>Sign in</button></form>', 'https://example.com').blockers.loginWall, true);
    assert.equal(detectSafetyBlockers('<html>Checking your browser before accessing</html>', 'https://example.com').blockers.antiBot, true);

    const ambiguous = detectSafetyBlockers('<p>Please verify before continuing</p>', 'https://example.com');
    assert.equal(ambiguous.blocked, true);
    assert.ok(ambiguous.detail);

    const clean = detectSafetyBlockers(readFixture('greenhouse.html'), 'https://boards.greenhouse.io/acme/1');
    assert.equal(clean.blocked, false);
});

// --- 3. Schema Partial Unique Index Verification ---

test('ApplicationSubmissionModel defines partial unique index on { userId, jobId } for submitted status', () => {
    const indexes = ApplicationSubmissionModel.schema.indexes();
    const partialIdx = indexes.find(
        ([fields, opts]) => fields.userId === 1 && fields.jobId === 1 && opts?.unique === true && opts?.partialFilterExpression?.status === 'submitted'
    );
    assert.ok(partialIdx, 'Expected partial unique index on { userId: 1, jobId: 1 } where status === "submitted"');
});

// --- 4. Playwright Adapter Tests (Local DOM via page.setContent) ---

test('Adapters fill Greenhouse, Lever, generic forms without clicking submit, and Workday/Ashby/SmartRecruiters return manual_action_required', async () => {
    const browser = await launchTrackedBrowser();
    const page = await browser.newPage();
    const draft = buildDraftFixture();
    const pdfBuf = Buffer.from('%PDF-1.4 sample');

    // Greenhouse
    await page.setContent(readFixture('greenhouse.html'));
    const ghRes = await greenhouseAdapter.fillForm(page, draft, { tailoredResumePdf: pdfBuf });
    assert.ok(ghRes.filled.includes('firstName'));
    assert.ok(ghRes.filled.includes('email'));
    assert.ok(ghRes.filled.includes('resumeFile'));
    assert.equal(await page.locator('#email').inputValue(), 'aarav@example.com');

    // Lever
    await page.setContent(readFixture('lever.html'));
    const lvRes = await leverAdapter.fillForm(page, draft, { tailoredResumePdf: pdfBuf });
    assert.ok(lvRes.filled.includes('fullName'));
    assert.ok(lvRes.filled.includes('resumeFile'));
    assert.equal(await page.locator('input[name="name"]').inputValue(), 'Aarav Sharma');

    // Generic
    await page.setContent('<form><input name="email" type="email"/><input name="unknown_q" type="text"/></form>');
    const genRes = await genericAdapter.fillForm(page, draft, { tailoredResumePdf: pdfBuf });
    assert.ok(genRes.filled.includes('email'));
    assert.ok(genRes.unfilled.includes('resumeFile'));

    // Workday, Ashby, SmartRecruiters
    await page.setContent(readFixture('workday-login.html'));
    assert.equal((await workdayAdapter.fillForm(page, draft, {})).manualActionRequired, true);
    assert.equal((await ashbyAdapter.fillForm(page, draft, {})).manualActionRequired, true);
    assert.equal((await smartrecruitersAdapter.fillForm(page, draft, {})).manualActionRequired, true);
});

// --- 5. automateApplication & submitApprovedApplication End-to-End Tests ---

test('automateApplication enforces duplicate/incomplete checks and pauses at awaiting_approval without clicking submit', async () => {
    const dupModel = createSubmissionModelMock([{ userId: 'user_1', jobId: 'job_1', status: 'submitted', attemptNumber: 1 }]);
    await assert.rejects(
        () => automateApplication('user_1', 'job_1', {}, { applicationSubmissionModel: dupModel }),
        (err) => err instanceof ApplicationAutomationError && err.code === 'DUPLICATE_SUBMISSION'
    );

    const incompleteModel = createSubmissionModelMock();
    await assert.rejects(
        () => automateApplication('user_1', 'job_1', {}, {
            applicationSubmissionModel: incompleteModel,
            jobListingModel: { async findById() { return { _id: 'job_1', applyUrl: 'https://boards.greenhouse.io/acme/1' }; } },
            applicationDraftModel: { async findOne() { return buildDraftFixture('draft'); } }
        }),
        (err) => err instanceof ApplicationAutomationError && err.code === 'INCOMPLETE_DRAFT'
    );
});

test('automateApplication and submitApprovedApplication handle local mock server submit, CAPTCHA block, unverified fail, and single-use token', async (t) => {
    let mode = 'success';
    let submitHits = 0;

    const server = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        if (req.url.startsWith('/thanks')) {
            submitHits += 1;
            if (mode === 'unverified') {
                return res.end(readFixture('error.html'));
            }
            return res.end(readFixture('success.html'));
        }
        if (mode === 'captcha') {
            return res.end(readFixture('captcha.html'));
        }
        return res.end(readFixture('greenhouse.html'));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const subModel = createSubmissionModelMock();
    const deps = {
        applicationSubmissionModel: subModel,
        jobListingModel: { async findById() { return { _id: 'job_1', applyUrl: `${baseUrl}/apply` }; } },
        applicationDraftModel: { async findOne() { return buildDraftFixture('ready_for_review'); } },
        tailoredResumeModel: { async findOne() { return null; } },
        saveScreenshotFn: async (id, stage) => `uploads/application-screenshots/${id}/${stage}.png`
    };

    // 1. Happy path -> awaiting_approval, zero submits
    const prep = await automateApplication('user_1', 'job_1', { tailoredResumeBuffer: Buffer.from('%PDF-1.4') }, deps);
    assert.equal(prep.status, 'awaiting_approval');
    assert.ok(prep.approvalToken);
    assert.equal(submitHits, 0);

    // 2. Invalid token -> APPROVAL_REQUIRED
    await assert.rejects(
        () => submitApprovedApplication('user_1', 'job_1', 'wrong-token', {}, deps),
        (err) => err instanceof ApplicationAutomationError && err.code === 'APPROVAL_REQUIRED'
    );

    // 3. Page turns into CAPTCHA before submit -> SAFETY_BLOCK
    mode = 'captcha';
    await assert.rejects(
        () => submitApprovedApplication('user_1', 'job_1', prep.approvalToken, {}, deps),
        (err) => err instanceof ApplicationAutomationError && err.code === 'SAFETY_BLOCK'
    );
    // Token was invalidated even on failure
    await assert.rejects(
        () => submitApprovedApplication('user_1', 'job_1', prep.approvalToken, {}, deps),
        (err) => err instanceof ApplicationAutomationError && err.code === 'APPROVAL_REQUIRED'
    );

    // 4. Unverified result page -> status 'failed', SUBMISSION_UNVERIFIED
    mode = 'unverified';
    const prep2 = await automateApplication('user_1', 'job_1', { tailoredResumeBuffer: Buffer.from('%PDF-1.4') }, deps);
    // Reset to form for prepare, then switch to unverified on /thanks
    assert.equal(prep2.status, 'awaiting_approval');
    const failedSub = await submitApprovedApplication('user_1', 'job_1', prep2.approvalToken, {}, deps);
    assert.equal(failedSub.status, 'failed');
    assert.equal(failedSub.error.code, 'SUBMISSION_UNVERIFIED');

    // 5. Verified submit -> status 'submitted', second call with same token fails
    mode = 'success';
    const prep3 = await automateApplication('user_1', 'job_1', { tailoredResumeBuffer: Buffer.from('%PDF-1.4') }, deps);
    const prevHits = submitHits;
    const submitted = await submitApprovedApplication('user_1', 'job_1', prep3.approvalToken, {}, deps);
    assert.equal(submitted.status, 'submitted');
    assert.equal(submitted.submission.confirmationId, 'APP-2026-991');
    assert.equal(submitHits, prevHits + 1);

    await assert.rejects(
        () => submitApprovedApplication('user_1', 'job_1', prep3.approvalToken, {}, deps),
        (err) => err instanceof ApplicationAutomationError && err.code === 'DUPLICATE_SUBMISSION'
    );
});

// --- 6. LangGraph Two-Gate Integration Tests ---

test('LangGraph enforces two-gate approval (humanApproval -> submission -> submissionApproval -> submissionVerification)', async () => {
    const graph = buildApplyMateGraph(createInMemoryCheckpointer());
    let externalSubmitCalls = 0;

    const services = {
        candidateProfileModel: { async findOne() { return { _id: 'prof_1', user: 'user_1' }; } },
        jobListingModel: { async findById(id) { return { _id: id }; } },
        matchJobs: async () => [{ _id: 'm1', jobId: 'job_1', score: 90 }],
        upsertMatches: async (_u, m) => m,
        generateAndSaveTailoredResume: async () => ({ _id: 'tr_1' }),
        generateAndSaveApplicationDraft: async () => ({ _id: 'draft_1', userInputRequired: [] }),
        automateApplication: async () => ({
            status: 'awaiting_approval',
            approvalToken: 'tok_123',
            filledFields: ['email'],
            unfilledFields: [],
            submission: { _id: 'sub_1', ats: 'greenhouse', status: 'awaiting_approval' }
        }),
        submitApprovedApplication: async () => {
            externalSubmitCalls += 1;
            return { _id: 'sub_1', status: 'submitted', submission: { confirmationId: 'CONF-1' } };
        }
    };
    const mockRunModel = { async findOneAndUpdate() { return {}; } };

    // Start -> Gate 1 interrupt (humanApproval)
    const s1 = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );
    assert.equal(s1.state.currentStep, 'human_approval');
    assert.equal(externalSubmitCalls, 0);

    // Gate 1 approved -> runs submissionNode -> Gate 2 interrupt (submissionApproval)
    const s2 = await resumeWorkflow(
        s1.threadId,
        'user_1',
        { approvalDecision: 'approved' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );
    assert.equal(s2.state.currentStep, 'submission_approval');
    assert.equal(externalSubmitCalls, 0);

    // Gate 2 submit -> submissionVerification -> completed
    const s3 = await resumeWorkflow(
        s1.threadId,
        'user_1',
        { submissionDecision: 'submit' },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );
    assert.equal(externalSubmitCalls, 1);
    assert.equal(s3.state.currentStep, 'completed');
    assert.equal(s3.state.submission.status, 'submitted');

    // Gate 2 abort -> completed without external submit
    const sAbort1 = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services },
        { graph, workflowRunModel: mockRunModel }
    );
    await resumeWorkflow(sAbort1.threadId, 'user_1', { approvalDecision: 'approved' }, { services }, { graph, workflowRunModel: mockRunModel });
    const sAbort2 = await resumeWorkflow(sAbort1.threadId, 'user_1', { submissionDecision: 'abort' }, { services }, { graph, workflowRunModel: mockRunModel });
    assert.equal(externalSubmitCalls, 1);
    assert.equal(sAbort2.state.currentStep, 'completed');
    assert.equal(sAbort2.state.submission.status, 'aborted');

    // manual_action_required -> manualAction node
    const manualServices = {
        ...services,
        automateApplication: async () => ({
            status: 'manual_action_required',
            submission: { _id: 'sub_2', ats: 'workday', status: 'manual_action_required', detection: { loginWall: true } }
        })
    };
    const sMan1 = await startWorkflow(
        'user_1',
        { jobId: 'job_1', artifacts: { candidateProfileId: 'prof_1' } },
        { services: manualServices },
        { graph, workflowRunModel: mockRunModel }
    );
    const sMan2 = await resumeWorkflow(sMan1.threadId, 'user_1', { approvalDecision: 'approved' }, { services: manualServices }, { graph, workflowRunModel: mockRunModel });
    assert.equal(sMan2.state.currentStep, 'manual_action_required');
});

// --- 7. API Route Tests ---

test('Automation API routes enforce auth, validation, sanitization, and ownership', async (t) => {
    const app = express();
    app.use(express.json());

    let authUser = null;
    const auth = (req, res, next) => {
        if (!authUser) return res.status(401).json({ message: 'Unauthorized' });
        req.user = { id: authUser };
        next();
    };

    const controller = createApplicationAutomationController({
        automateApplicationFn: async () => ({
            status: 'awaiting_approval',
            approvalToken: 'tok_abc',
            submission: { _id: 'sub_1', ats: 'greenhouse', approvalToken: 'tok_abc' },
            filledFields: ['email'],
            unfilledFields: []
        }),
        submissionModel: {
            findOne: ({ userId, jobId }) => ({
                sort: async () => (userId === 'user_1' && jobId === 'job_1' ? { _id: 'sub_1', approvalToken: 'secret' } : null)
            })
        }
    });

    app.post('/api/agents/application-automation/:jobId/prepare', auth, controller.prepareSubmission);
    app.post('/api/agents/application-automation/:jobId/submit', auth, controller.submitApproved);
    app.get('/api/agents/application-automation/:jobId', auth, controller.getSubmission);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1/prepare`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1`)).status, 401);

    authUser = 'user_2';
    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1`)).status, 404);

    const prepRes = await fetch(`${baseUrl}/api/agents/application-automation/job_1/prepare`, { method: 'POST' });
    const prepBody = await prepRes.json();
    assert.equal(prepRes.status, 200);
    assert.equal(prepBody.status, 'awaiting_approval');
    assert.equal(prepBody.submission.approvalToken, undefined);

    const badSubmit = await fetch(`${baseUrl}/api/agents/application-automation/job_1/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
    });
    assert.equal(badSubmit.status, 400);
});

test('GET /api/agents/application-automation returns counts object by status', async (t) => {
    const app = express();
    const auth = (req, _res, next) => { req.user = { id: 'user_1' }; next(); };
    const controller = createApplicationAutomationController({
        submissionModel: {
            find: () => ({ sort: () => ({ skip: () => ({ limit: async () => [{ _id: 's1', status: 'submitted' }] }) }) }),
            countDocuments: async () => 1,
            aggregate: async () => [
                { _id: 'submitted', count: 2 },
                { _id: 'awaiting_approval', count: 1 }
            ]
        }
    });
    app.get('/api/agents/application-automation', auth, controller.listSubmissions);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());

    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/agents/application-automation`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.counts.submitted, 2);
    assert.equal(body.counts.awaiting_approval, 1);
    assert.equal(body.counts.manual_action_required, 0);
    assert.equal(body.counts.pending, 0);
});

test('GET /api/agents/application-automation/:jobId/screenshots/:stage enforces auth, ownership, path-traversal, and streams PNG', async (t) => {
    const app = express();
    let authUser = null;
    const auth = (req, res, next) => {
        if (!authUser) return res.status(401).json({ message: 'Unauthorized' });
        req.user = { id: authUser };
        next();
    };

    const pngFixture = path.join(FIXTURES_DIR, '1x1.png');
    const controller = createApplicationAutomationController({
        getSubmissionScreenshotFn: async (uid, jid, stage) => {
            if (uid !== 'user_1' || jid !== 'job_1') return null;
            if (stage === 'missing_stage') return null;
            return { stream: fs.createReadStream(pngFixture), mimeType: 'image/png' };
        }
    });
    app.get('/api/agents/application-automation/:jobId/screenshots/:stage', auth, controller.downloadScreenshot);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Unauthenticated -> 401
    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1/screenshots/pre_submit`)).status, 401);

    // Authenticated owner -> 200 image/png
    authUser = 'user_1';
    const okRes = await fetch(`${baseUrl}/api/agents/application-automation/job_1/screenshots/pre_submit`);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'image/png');
    const bytes = new Uint8Array(await okRes.arrayBuffer());
    assert.ok(bytes.length > 0);

    // Missing stage -> 404
    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1/screenshots/missing_stage`)).status, 404);

    // Other user -> 404
    authUser = 'user_2';
    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1/screenshots/pre_submit`)).status, 404);

    // Path traversal in stage param -> 400
    authUser = 'user_1';
    assert.equal((await fetch(`${baseUrl}/api/agents/application-automation/job_1/screenshots/..%2Fetc%2Fpasswd`)).status, 400);

    // Path traversal in stored submission.screenshots[].path -> rejected
    await assert.rejects(
        () => getSubmissionScreenshot('user_1', 'job_1', 'pre_submit', {
            submissionModel: {
                findOne: () => ({
                    sort: async () => ({
                        screenshots: [{ stage: 'pre_submit', path: '../../../etc/passwd' }]
                    })
                })
            }
        }),
        (err) => err.code === 'INVALID_SCREENSHOT_PATH'
    );
});
