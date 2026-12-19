const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const { detectAts } = require('./automation/atsDetector');
const { detectSafetyBlockers } = require('./automation/safetyDetector');
const artifactStorage = require('../adapters/artifactStorage.adapter');
const { emitEvent } = require('../adapters/notification.adapter');

const ADAPTERS = {
    greenhouse: require('./automation/adapters/greenhouse.adapter'),
    lever: require('./automation/adapters/lever.adapter'),
    workday: require('./automation/adapters/workday.adapter'),
    ashby: require('./automation/adapters/ashby.adapter'),
    smartrecruiters: require('./automation/adapters/smartrecruiters.adapter'),
    generic: require('./automation/adapters/generic.adapter')
};

const ADAPTER_VERSION = '1.0.0';
const APPROVAL_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const SCREENSHOT_ROOT = path.resolve(__dirname, '../../uploads/application-screenshots');
const STABLE_USER_AGENT = 'ApplyMateAI-Automation/1.0 (Playwright)';

class ApplicationAutomationError extends Error {
    constructor(message, statusCode = 500, code = 'APPLICATION_AUTOMATION_ERROR') {
        super(message);
        this.name = 'ApplicationAutomationError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

const fs = require('node:fs');

function resolveChromeExecutable() {
    if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
        return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    }
    try {
        const defaultPath = chromium.executablePath();
        if (defaultPath && fs.existsSync(defaultPath)) {
            return undefined;
        }
    } catch {
        // Fallback to system Chrome if Playwright binary wasn't downloaded
    }
    const candidates = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    return candidates.find((p) => fs.existsSync(p));
}

async function launchBrowser({
    playwrightChromium = chromium,
    headless = true,
    timeout = 30000,
    navigationTimeout = 60000
} = {}) {
    const executablePath = playwrightChromium === chromium ? resolveChromeExecutable() : undefined;
    const browser = await playwrightChromium.launch({
        headless,
        ...(executablePath ? { executablePath } : {})
    });
    const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        userAgent: STABLE_USER_AGENT
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);
    page.setDefaultNavigationTimeout(navigationTimeout);
    return { browser, context, page };
}

async function closeBrowser(browser) {
    if (browser && typeof browser.close === 'function') {
        await browser.close();
    }
}

async function emitNotificationSafe(eventName, payload) {
    try {
        await emitEvent(eventName, payload);
    } catch (err) {
        console.error('Notification emit failed:', err.message);
    }
}

async function saveScreenshotAdapter(submissionId, stage, buffer, { screenshotRoot = SCREENSHOT_ROOT } = {}) {
    const safeId = String(submissionId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeStage = String(stage).replace(/[^a-zA-Z0-9_-]/g, '_');
    const key = path.posix.join('application-screenshots', safeId, `${safeStage}.png`);
    const saveOpts = { contentType: 'image/png' };
    if (screenshotRoot && screenshotRoot !== SCREENSHOT_ROOT) {
        saveOpts.uploadsRoot = path.resolve(screenshotRoot, '..');
    }
    const res = await artifactStorage.saveArtifact(buffer, key, saveOpts);
    return path.posix.join('uploads', res.key);
}

async function captureScreenshot(page, stage, submission, { saveScreenshotFn = saveScreenshotAdapter } = {}) {
    const buffer = await page.screenshot({ fullPage: true });
    const relPath = await saveScreenshotFn(submission._id || submission.id || 'pending', stage, buffer);
    if (!Array.isArray(submission.screenshots)) {
        submission.screenshots = [];
    }
    submission.screenshots.push({
        stage,
        path: relPath,
        capturedAt: new Date().toISOString()
    });
    return relPath;
}

async function navigateAndInspect(page, url) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const html = await page.content();
    const currentUrl = page.url() || url;
    const safety = detectSafetyBlockers(html, currentUrl);
    const atsResult = detectAts(currentUrl, html);

    if (safety.blocked) {
        const err = new ApplicationAutomationError(
            safety.detail || 'Safety blocker detected; manual action required.',
            409,
            'SAFETY_BLOCK'
        );
        err.blockers = safety.blockers;
        err.html = html;
        err.ats = atsResult.ats;
        throw err;
    }

    return {
        html,
        blocked: false,
        blockers: safety.blockers,
        ats: atsResult.ats
    };
}

async function fillApplication(page, applicationDraft, tailoredResumeBuffer, adapter) {
    return adapter.fillForm(page, applicationDraft, { tailoredResumePdf: tailoredResumeBuffer });
}

async function captureSubmissionScreenshot(page, submission, opts) {
    return captureScreenshot(page, 'pre_submit', submission, opts);
}

async function submitApplication(page, adapter) {
    const submitBtn = await adapter.findSubmissionButton(page);
    if (!submitBtn) {
        throw new ApplicationAutomationError(
            'Could not locate submission button on external form.',
            422,
            'NO_SUBMISSION_BUTTON'
        );
    }

    await Promise.all([
        page.waitForLoadState('domcontentloaded').catch(() => {}),
        submitBtn.click()
    ]);

    const confirmationUrl = page.url();
    const confirmationText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    const idMatch = confirmationText.match(/(?:confirmation|reference|application)\s*(?:id|#|number)[:\s-]*([A-Z0-9-]{4,32})/i);

    return {
        confirmationUrl,
        confirmationText: confirmationText.trim().slice(0, 1000),
        ...(idMatch ? { confirmationId: idMatch[1] } : {})
    };
}

function verifySubmission(pageHtml, confirmationText = '') {
    const combined = `${String(pageHtml || '')} ${String(confirmationText || '')}`.toLowerCase();
    const evidence = [];

    const positiveSignals = [
        'thank you',
        'application received',
        'successfully submitted',
        'we have received your application',
        'application submitted'
    ];
    for (const signal of positiveSignals) {
        if (combined.includes(signal)) {
            evidence.push(signal);
        }
    }

    if (/\b(?:error occurred|submission failed|something went wrong|invalid|required field)\b/i.test(combined)) {
        return { verified: false, evidence: [] };
    }

    return {
        verified: evidence.length > 0,
        evidence
    };
}

function getAdapter(ats) {
    return ADAPTERS[ats] || null;
}

/**
 * Phase 7 Stage 1: Navigates, runs safety checks, detects ATS, fills form,
 * captures pre-submit screenshot, and pauses in `awaiting_approval` with a
 * single-use approvalToken. Never clicks submit.
 */
async function automateApplication(
    userId,
    jobId,
    options = {},
    {
        applicationSubmissionModel = require('../models/applicationSubmission.model'),
        jobListingModel = require('../models/jobListing.model'),
        applicationDraftModel = require('../models/applicationDraft.model'),
        tailoredResumeModel = require('../models/tailoredResume.model'),
        getPdfStreamFn = require('../services/resumeOptimization.service').getPdfStream,
        playwrightChromium = chromium,
        saveScreenshotFn = saveScreenshotAdapter,
        navigateFn = navigateAndInspect
    } = {}
) {
    // 1. Pre-check: prevent duplicate submission
    const existingSubmitted = await applicationSubmissionModel.findOne({
        userId,
        jobId,
        status: 'submitted'
    });
    if (existingSubmitted) {
        throw new ApplicationAutomationError(
            'Application has already been submitted for this job.',
            409,
            'DUPLICATE_SUBMISSION'
        );
    }

    // 2. Load JobListing, ApplicationDraft, and TailoredResume PDF buffer
    const job = await jobListingModel.findById(jobId);
    if (!job || !job.applyUrl) {
        throw new ApplicationAutomationError('Job listing or applyUrl not found.', 404, 'JOB_NOT_FOUND');
    }

    const draft = await applicationDraftModel.findOne({ userId, jobId });
    if (!draft) {
        throw new ApplicationAutomationError('Application draft not found.', 404, 'DRAFT_NOT_FOUND');
    }
    if (draft.status === 'draft') {
        throw new ApplicationAutomationError(
            'Application draft has unresolved userInputRequired items.',
            400,
            'INCOMPLETE_DRAFT'
        );
    }

    let tailoredResumeBuffer = options.tailoredResumeBuffer || null;
    const tailoredResume = await tailoredResumeModel.findOne({ userId, jobId });
    if (!tailoredResumeBuffer && tailoredResume?.pdf?.key && typeof getPdfStreamFn === 'function') {
        try {
            const { stream } = await getPdfStreamFn(userId, jobId);
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            tailoredResumeBuffer = Buffer.concat(chunks);
        } catch {
            tailoredResumeBuffer = null;
        }
    }

    // 3. Create submission record with incremented attemptNumber
    const priorAttempts = await applicationSubmissionModel
        .find({ userId, jobId })
        .sort({ attemptNumber: -1 })
        .limit(1);
    const nextAttempt = (priorAttempts?.[0]?.attemptNumber || 0) + 1;

    const submission = await applicationSubmissionModel.create({
        userId,
        jobId,
        applicationDraftId: draft._id,
        ...(tailoredResume?._id ? { tailoredResumeId: tailoredResume._id } : {}),
        applyUrl: job.applyUrl,
        status: 'in_progress',
        attemptNumber: nextAttempt,
        metadata: {
            startedAt: new Date().toISOString(),
            adapterVersion: ADAPTER_VERSION
        }
    });

    const { browser, page } = await launchBrowser({
        playwrightChromium,
        headless: options.headless ?? true
    });

    try {
        // Optional hook for tests to setContent instead of external HTTP navigation
        if (typeof options.preparePageFn === 'function') {
            await options.preparePageFn(page);
        }

        let inspected;
        try {
            inspected = await navigateFn(page, job.applyUrl);
        } catch (err) {
            if (err.code === 'SAFETY_BLOCK') {
                submission.status = 'manual_action_required';
                submission.ats = err.ats || 'unknown';
                submission.detection = { ...err.blockers, detail: err.message };
                await captureScreenshot(page, 'safety_block', submission, { saveScreenshotFn }).catch(() => {});
                submission.metadata.finishedAt = new Date().toISOString();
                await submission.save();
                await emitNotificationSafe('application.manual_action_required', {
                    userId: String(submission.userId),
                    jobId: String(submission.jobId),
                    submissionId: String(submission._id),
                    reason: err.message,
                    ats: submission.ats
                });
                return { status: 'manual_action_required', submission };
            }
            throw err;
        }

        submission.ats = inspected.ats;
        const adapter = getAdapter(inspected.ats);
        if (!adapter || !adapter.supported) {
            submission.status = 'manual_action_required';
            submission.error = {
                stage: 'ats_detection',
                message: `ATS '${inspected.ats}' requires manual application.`,
                code: 'UNSUPPORTED_ATS'
            };
            await captureScreenshot(page, 'unsupported_ats', submission, { saveScreenshotFn }).catch(() => {});
            submission.metadata.finishedAt = new Date().toISOString();
            await submission.save();
            await emitNotificationSafe('application.manual_action_required', {
                userId: String(submission.userId),
                jobId: String(submission.jobId),
                submissionId: String(submission._id),
                reason: submission.error.message,
                ats: inspected.ats
            });
            return { status: 'manual_action_required', submission };
        }

        const fillResult = await fillApplication(page, draft, tailoredResumeBuffer, adapter);
        submission.filledFields = fillResult.filled || [];
        submission.unfilledFields = fillResult.unfilled || [];

        if (fillResult.manualActionRequired) {
            submission.status = 'manual_action_required';
            submission.error = {
                stage: 'fill',
                message: fillResult.reason || 'Manual action required during form fill.',
                code: 'MANUAL_ACTION_REQUIRED'
            };
            await captureScreenshot(page, 'manual_action', submission, { saveScreenshotFn }).catch(() => {});
            submission.metadata.finishedAt = new Date().toISOString();
            await submission.save();
            await emitNotificationSafe('application.manual_action_required', {
                userId: String(submission.userId),
                jobId: String(submission.jobId),
                submissionId: String(submission._id),
                reason: submission.error.message,
                ats: submission.ats
            });
            return { status: 'manual_action_required', submission };
        }

        // Pause for Gate 2 human approval with single-use opaque token
        const approvalToken = crypto.randomBytes(24).toString('hex');
        submission.approvalToken = approvalToken;
        submission.approvalTokenExpiresAt = new Date(Date.now() + APPROVAL_TOKEN_TTL_MS);
        submission.status = 'awaiting_approval';
        await captureSubmissionScreenshot(page, submission, { saveScreenshotFn }).catch(() => {});
        await submission.save();

        return {
            status: 'awaiting_approval',
            submission,
            approvalToken,
            filledFields: submission.filledFields,
            unfilledFields: submission.unfilledFields
        };
    } finally {
        await closeBrowser(browser);
    }
}

/**
 * Phase 7 Stage 2: Executes actual external submission ONLY after explicit
 * human approval with a valid single-use approvalToken.
 */
async function submitApprovedApplication(
    userId,
    jobId,
    approvalToken,
    options = {},
    {
        applicationSubmissionModel = require('../models/applicationSubmission.model'),
        jobListingModel = require('../models/jobListing.model'),
        applicationDraftModel = require('../models/applicationDraft.model'),
        tailoredResumeModel = require('../models/tailoredResume.model'),
        getPdfStreamFn = require('../services/resumeOptimization.service').getPdfStream,
        playwrightChromium = chromium,
        saveScreenshotFn = saveScreenshotAdapter,
        navigateFn = navigateAndInspect
    } = {}
) {
    if (!approvalToken || typeof approvalToken !== 'string') {
        throw new ApplicationAutomationError('Valid approvalToken is required.', 400, 'APPROVAL_REQUIRED');
    }

    // Re-check duplicate submission before anything else
    const alreadySubmitted = await applicationSubmissionModel.findOne({
        userId,
        jobId,
        status: 'submitted'
    });
    if (alreadySubmitted) {
        throw new ApplicationAutomationError(
            'Application has already been submitted for this job.',
            409,
            'DUPLICATE_SUBMISSION'
        );
    }

    const submission = await applicationSubmissionModel.findOne({
        userId,
        jobId,
        approvalToken
    });
    if (!submission || submission.status !== 'awaiting_approval') {
        throw new ApplicationAutomationError(
            'Invalid or already-consumed approval token.',
            403,
            'APPROVAL_REQUIRED'
        );
    }

    if (submission.approvalTokenExpiresAt && new Date(submission.approvalTokenExpiresAt).getTime() < Date.now()) {
        throw new ApplicationAutomationError('Approval token has expired.', 403, 'APPROVAL_TOKEN_EXPIRED');
    }

    // Invalidate token immediately (single-use enforcement even if submission fails)
    submission.approvalToken = null;
    submission.approvalTokenExpiresAt = null;
    submission.status = 'submitting';
    await submission.save();

    const job = await jobListingModel.findById(jobId);
    const draft = await applicationDraftModel.findOne({ userId, jobId });
    let tailoredResumeBuffer = options.tailoredResumeBuffer || null;
    const tailoredResume = await tailoredResumeModel.findOne({ userId, jobId });
    if (!tailoredResumeBuffer && tailoredResume?.pdf?.key && typeof getPdfStreamFn === 'function') {
        try {
            const { stream } = await getPdfStreamFn(userId, jobId);
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            tailoredResumeBuffer = Buffer.concat(chunks);
        } catch {
            tailoredResumeBuffer = null;
        }
    }

    const { browser, page } = await launchBrowser({
        playwrightChromium,
        headless: options.headless ?? true
    });

    try {
        if (typeof options.preparePageFn === 'function') {
            await options.preparePageFn(page);
        }

        const inspected = await navigateFn(page, job.applyUrl);
        const adapter = getAdapter(inspected.ats);
        if (!adapter || !adapter.supported) {
            submission.status = 'manual_action_required';
            submission.metadata.finishedAt = new Date().toISOString();
            await submission.save();
            await emitNotificationSafe('application.manual_action_required', {
                userId: String(submission.userId),
                jobId: String(submission.jobId),
                submissionId: String(submission._id),
                reason: 'Unsupported ATS on submission.',
                ats: submission.ats
            });
            return submission;
        }

        await fillApplication(page, draft, tailoredResumeBuffer, adapter);

        const submitBtn = await adapter.findSubmissionButton(page);
        if (!submitBtn) {
            submission.status = 'manual_action_required';
            submission.error = {
                stage: 'submit',
                message: 'Submit button not found on external page.',
                code: 'NO_SUBMISSION_BUTTON'
            };
            submission.metadata.finishedAt = new Date().toISOString();
            await submission.save();
            await emitNotificationSafe('application.manual_action_required', {
                userId: String(submission.userId),
                jobId: String(submission.jobId),
                submissionId: String(submission._id),
                reason: submission.error.message,
                ats: submission.ats
            });
            return submission;
        }

        const submitRes = await submitApplication(page, adapter);
        const postHtml = await page.content().catch(() => '');
        const verification = verifySubmission(postHtml, submitRes.confirmationText);

        await captureScreenshot(page, 'post_submit', submission, { saveScreenshotFn }).catch(() => {});

        if (!verification.verified) {
            submission.status = 'failed';
            submission.error = {
                stage: 'verify',
                message: 'Submission could not be verified on confirmation page. Please verify manually.',
                code: 'SUBMISSION_UNVERIFIED'
            };
            submission.metadata.finishedAt = new Date().toISOString();
            await submission.save();
            await emitNotificationSafe('application.verification_required', {
                userId: String(submission.userId),
                jobId: String(submission.jobId),
                submissionId: String(submission._id),
                reason: submission.error.message
            });
            return submission;
        }

        submission.status = 'submitted';
        submission.submission = {
            ...submitRes,
            submittedAt: new Date().toISOString()
        };
        submission.metadata.finishedAt = new Date().toISOString();
        await submission.save();
        await emitNotificationSafe('application.submitted', {
            userId: String(submission.userId),
            jobId: String(submission.jobId),
            submissionId: String(submission._id),
            ats: submission.ats,
            confirmationId: submission.submission?.confirmationId || null,
            submittedAt: submission.submission?.submittedAt || null
        });
        return submission;
    } catch (err) {
        if (err.code === 'SAFETY_BLOCK') {
            submission.status = 'manual_action_required';
            submission.detection = { ...err.blockers, detail: err.message };
            submission.metadata.finishedAt = new Date().toISOString();
            await submission.save();
            await emitNotificationSafe('application.manual_action_required', {
                userId: String(submission.userId),
                jobId: String(submission.jobId),
                submissionId: String(submission._id),
                reason: err.message,
                ats: submission.ats
            });
            throw err;
        }
        submission.status = 'failed';
        submission.error = {
            stage: 'submit',
            message: err.message || 'Submission failed.',
            code: err.code || 'SUBMISSION_ERROR'
        };
        submission.metadata.finishedAt = new Date().toISOString();
        await submission.save();
        throw err;
    } finally {
        await closeBrowser(browser);
    }
}

module.exports = {
    ApplicationAutomationError,
    ADAPTER_VERSION,
    launchBrowser,
    closeBrowser,
    navigateAndInspect,
    captureScreenshot,
    fillApplication,
    captureSubmissionScreenshot,
    submitApplication,
    verifySubmission,
    automateApplication,
    submitApprovedApplication
};
