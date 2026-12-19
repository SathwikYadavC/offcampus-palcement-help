const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

function inferContentType(key) {
    const lower = String(key || '').toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    return 'application/octet-stream';
}

function validateKey(key) {
    if (typeof key !== 'string' || !key.trim()) {
        throw new Error('Artifact key must be a non-empty string.');
    }
    if (
        key.startsWith('/') ||
        key.includes('\\') ||
        key.includes('\0') ||
        key.split('/').some((seg) => seg === '..')
    ) {
        throw new Error(`Invalid artifact key: ${key}`);
    }
}

function resolveUnderUploads(key, uploadsRoot = UPLOADS_ROOT) {
    validateKey(key);
    const resolved = path.resolve(uploadsRoot, key);
    const rel = path.relative(uploadsRoot, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`Artifact key escapes uploads root: ${key}`);
    }
    return resolved;
}

/**
 * Saves an artifact buffer under `key` (e.g. "tailored-resumes/u1/j1.pdf").
 * S3 swap contract: upload to S3_BUCKET with Key=key, ContentType, and return
 * `{ key, bytes: buffer.length, contentType, storage: 's3' }`.
 */
async function saveArtifact(buffer, key, options = {}) {
    if (!Buffer.isBuffer(buffer)) {
        throw new Error('Artifact content must be a Buffer.');
    }
    const uploadsRoot = options.uploadsRoot || UPLOADS_ROOT;
    const fullPath = resolveUnderUploads(key, uploadsRoot);
    await fsp.mkdir(path.dirname(fullPath), { recursive: true });
    await fsp.writeFile(fullPath, buffer);
    return {
        key,
        bytes: buffer.length,
        contentType: options.contentType ?? inferContentType(key),
        storage: 'local'
    };
}

/**
 * Deletes an artifact by `key`. Idempotent: returns `{ deleted: false }` if missing.
 * S3 swap contract: DeleteObject on S3_BUCKET; return `{ deleted: boolean }`.
 */
async function deleteArtifact(key, options = {}) {
    const uploadsRoot = options.uploadsRoot || UPLOADS_ROOT;
    const fullPath = resolveUnderUploads(key, uploadsRoot);
    try {
        await fsp.unlink(fullPath);
        return { deleted: true };
    } catch (err) {
        if (err.code === 'ENOENT') {
            return { deleted: false };
        }
        throw err;
    }
}

/**
 * Returns a Node Readable stream for `key`, or `null` if not found.
 * S3 swap contract: return `s3.GetObject(...).Body`, or `null` on NoSuchKey.
 */
async function getArtifactStream(key, options = {}) {
    const uploadsRoot = options.uploadsRoot || UPLOADS_ROOT;
    const fullPath = resolveUnderUploads(key, uploadsRoot);
    try {
        await fsp.access(fullPath);
        return fs.createReadStream(fullPath);
    } catch (err) {
        if (err.code === 'ENOENT') {
            return null;
        }
        throw err;
    }
}

/**
 * Returns the local absolute path for `key` if it exists on local disk, else `null`.
 * S3 swap contract: always returns `null` when storage is `'s3'`.
 */
async function getArtifactPath(key, options = {}) {
    const uploadsRoot = options.uploadsRoot || UPLOADS_ROOT;
    const fullPath = resolveUnderUploads(key, uploadsRoot);
    try {
        await fsp.access(fullPath);
        return fullPath;
    } catch (err) {
        if (err.code === 'ENOENT') {
            return null;
        }
        throw err;
    }
}

function getStorageKind() {
    return 'local';
}

module.exports = {
    UPLOADS_ROOT,
    saveArtifact,
    deleteArtifact,
    getArtifactStream,
    getArtifactPath,
    getStorageKind
};
