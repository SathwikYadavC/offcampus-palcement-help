const fs = require('node:fs');
const path = require('node:path');
const ApplicationSubmissionModel = require('../models/applicationSubmission.model');
const artifactStorage = require('../adapters/artifactStorage.adapter');

const BACKEND_ROOT = path.resolve(__dirname, '../..');
const SCREENSHOTS_ROOT = path.resolve(BACKEND_ROOT, 'uploads/application-screenshots');

function normalizeScreenshotKey(rawPath) {
    const str = String(rawPath || '');
    if (str.startsWith('uploads/')) {
        return str.slice('uploads/'.length);
    }
    return str;
}

/**
 * Resolves and streams a submission screenshot for the authenticated owner.
 * Returns `{ stream, mimeType }`, `{ missing: true }`, or `null`.
 */
async function getSubmissionScreenshot(
    userId,
    jobId,
    stage,
    {
        submissionModel = ApplicationSubmissionModel,
        getStorageKindFn = artifactStorage.getStorageKind,
        getArtifactPathFn = artifactStorage.getArtifactPath,
        getArtifactStreamFn = artifactStorage.getArtifactStream,
        createReadStreamFn = fs.createReadStream
    } = {}
) {
    const submission = await submissionModel
        .findOne({ userId, jobId })
        .sort({ attemptNumber: -1 });

    if (!submission) {
        return null;
    }

    const entry = (submission.screenshots || []).find((s) => s.stage === stage);
    if (!entry || !entry.path) {
        return null;
    }

    const key = normalizeScreenshotKey(entry.path);
    if (key.includes('..') || key.startsWith('/') || key.includes('\\') || key.includes('\0')) {
        const err = new Error('Invalid screenshot path.');
        err.code = 'INVALID_SCREENSHOT_PATH';
        throw err;
    }

    if (getStorageKindFn() === 'local') {
        let localPath;
        try {
            localPath = await getArtifactPathFn(key);
        } catch {
            const err = new Error('Invalid screenshot path.');
            err.code = 'INVALID_SCREENSHOT_PATH';
            throw err;
        }
        if (!localPath) {
            return { missing: true };
        }
        const rel = path.relative(SCREENSHOTS_ROOT, localPath);
        if (rel.startsWith('..') || path.isAbsolute(rel) || rel === '') {
            const err = new Error('Invalid screenshot path.');
            err.code = 'INVALID_SCREENSHOT_PATH';
            throw err;
        }
        return {
            stream: createReadStreamFn(localPath),
            mimeType: 'image/png'
        };
    }

    const stream = await getArtifactStreamFn(key);
    if (!stream) {
        return { missing: true };
    }
    return {
        stream,
        mimeType: 'image/png'
    };
}

module.exports = {
    SCREENSHOTS_ROOT,
    getSubmissionScreenshot
};
