const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const artifactStorage = require('../src/adapters/artifactStorage.adapter');

const TEST_ROOT = path.join(os.tmpdir(), `applymate-artifact-adapter-${process.pid}`);

test.afterEach(async () => {
    await fsp.rm(TEST_ROOT, { recursive: true, force: true });
});

test('getStorageKind returns local for default adapter', () => {
    assert.equal(artifactStorage.getStorageKind(), 'local');
});

test('saveArtifact persists buffer and returns contract metadata', async () => {
    const buf = Buffer.from('%PDF-1.4\nhello', 'utf8');
    const res = await artifactStorage.saveArtifact(buf, 'tailored-resumes/u1_j1.pdf', {
        contentType: 'application/pdf',
        uploadsRoot: TEST_ROOT
    });

    assert.equal(res.key, 'tailored-resumes/u1_j1.pdf');
    assert.equal(res.bytes, buf.length);
    assert.equal(res.contentType, 'application/pdf');
    assert.equal(res.storage, 'local');

    const storedPath = await artifactStorage.getArtifactPath(res.key, { uploadsRoot: TEST_ROOT });
    assert.ok(storedPath);
    assert.equal(fs.existsSync(storedPath), true);
});

test('getArtifactStream returns readable stream with exact saved bytes', async () => {
    const payload = Buffer.from('png-binary-content', 'utf8');
    await artifactStorage.saveArtifact(payload, 'application-screenshots/sub1/pre_submit.png', {
        contentType: 'image/png',
        uploadsRoot: TEST_ROOT
    });

    const stream = await artifactStorage.getArtifactStream('application-screenshots/sub1/pre_submit.png', {
        uploadsRoot: TEST_ROOT
    });
    assert.ok(stream);

    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    assert.deepEqual(Buffer.concat(chunks), payload);
});

test('getArtifactStream returns null when artifact does not exist', async () => {
    const stream = await artifactStorage.getArtifactStream('tailored-resumes/missing.pdf', {
        uploadsRoot: TEST_ROOT
    });
    assert.equal(stream, null);
});

test('deleteArtifact deletes existing file and returns deleted: true', async () => {
    await artifactStorage.saveArtifact(Buffer.from('data'), 'tailored-resumes/del.pdf', {
        uploadsRoot: TEST_ROOT
    });

    const del1 = await artifactStorage.deleteArtifact('tailored-resumes/del.pdf', { uploadsRoot: TEST_ROOT });
    assert.deepEqual(del1, { deleted: true });

    const stream = await artifactStorage.getArtifactStream('tailored-resumes/del.pdf', { uploadsRoot: TEST_ROOT });
    assert.equal(stream, null);
});

test('deleteArtifact returns deleted: false when file does not exist', async () => {
    const del = await artifactStorage.deleteArtifact('tailored-resumes/never-existed.pdf', {
        uploadsRoot: TEST_ROOT
    });
    assert.deepEqual(del, { deleted: false });
});

test('saveArtifact rejects path traversal keys', async () => {
    await assert.rejects(
        () => artifactStorage.saveArtifact(Buffer.from('x'), '../escape.txt', { uploadsRoot: TEST_ROOT }),
        /Invalid artifact key/
    );
    await assert.rejects(
        () => artifactStorage.saveArtifact(Buffer.from('x'), '/abs/path.txt', { uploadsRoot: TEST_ROOT }),
        /Invalid artifact key/
    );
});

test('saveArtifact rejects non-Buffer input', async () => {
    await assert.rejects(
        () => artifactStorage.saveArtifact('not-a-buffer', 'tailored-resumes/bad.pdf', { uploadsRoot: TEST_ROOT }),
        /Buffer/
    );
});
