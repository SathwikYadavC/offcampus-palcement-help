const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
    AppliedJobError,
    markApplied,
    listApplied,
    removeApplied,
    countApplied
} = require('../src/services/appliedJob.service');
const { createAppliedJobController } = require('../src/controllers/appliedJob.controller');

function createInMemoryAppliedJobModel(initial = []) {
    const store = [...initial];

    return {
        store,
        async findOneAndUpdate(filter, update, _options) {
            const idx = store.findIndex(
                (doc) => String(doc.userId) === String(filter.userId) && String(doc.jobId) === String(filter.jobId)
            );
            if (idx === -1) {
                const created = {
                    _id: `applied_${store.length + 1}`,
                    ...(update.$setOnInsert || {}),
                    ...(update.$set || {})
                };
                store.push(created);
                return created;
            }
            store[idx] = {
                ...store[idx],
                ...(update.$set || {})
            };
            return store[idx];
        },
        find(filter) {
            const matched = store.filter((doc) => String(doc.userId) === String(filter.userId));
            return {
                populate() {
                    return {
                        async lean() {
                            return matched;
                        }
                    };
                },
                async lean() {
                    return matched;
                }
            };
        },
        async findOneAndDelete(filter) {
            const idx = store.findIndex(
                (doc) => String(doc.userId) === String(filter.userId) && String(doc.jobId) === String(filter.jobId)
            );
            if (idx === -1) return null;
            const [removed] = store.splice(idx, 1);
            return removed;
        }
    };
}

test('markApplied is idempotent per { userId, jobId } and preserves original appliedAt', async () => {
    const appliedJobModel = createInMemoryAppliedJobModel();
    const jobListingModel = {
        findById(id) {
            return {
                lean: async () => ({
                    _id: id,
                    source: { name: 'Remotive' },
                    applyUrl: 'https://example.com/job/1',
                    deadlineAt: '2026-12-25T00:00:00.000Z'
                })
            };
        }
    };

    const first = await markApplied('user_1', 'job_1', {}, { appliedJobModel, jobListingModel });
    const originalAppliedAt = first.appliedAt;
    assert.equal(appliedJobModel.store.length, 1);
    assert.equal(first.source, 'Remotive');
    assert.equal(first.applyUrl, 'https://example.com/job/1');

    const second = await markApplied(
        'user_1',
        'job_1',
        { notes: 'Submitted via portal' },
        { appliedJobModel, jobListingModel }
    );
    assert.equal(appliedJobModel.store.length, 1);
    assert.equal(second.appliedAt, originalAppliedAt);
    assert.equal(second.notes, 'Submitted via portal');
});

test('removeApplied enforces ownership and throws 404 for another user', async () => {
    const appliedJobModel = createInMemoryAppliedJobModel([
        { _id: 'a1', userId: 'user_1', jobId: 'job_1', appliedAt: new Date() }
    ]);

    await assert.rejects(
        () => removeApplied('user_2', 'job_1', { appliedJobModel }),
        (err) => err instanceof AppliedJobError && err.statusCode === 404
    );
    assert.equal(appliedJobModel.store.length, 1);

    const removed = await removeApplied('user_1', 'job_1', { appliedJobModel });
    assert.deepEqual(removed, { deleted: true, jobId: 'job_1' });
    assert.equal(appliedJobModel.store.length, 0);
});

test('countApplied returns accurate total, closingSoon (<48h), and pastDeadline counts', async () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const appliedJobModel = createInMemoryAppliedJobModel([
        { userId: 'user_1', jobId: 'j1', deadlineAt: new Date('2026-12-19T12:00:00.000Z') }, // past
        { userId: 'user_1', jobId: 'j2', deadlineAt: new Date('2026-12-21T12:00:00.000Z') }, // +24h -> closingSoon
        { userId: 'user_1', jobId: 'j3', deadlineAt: new Date('2026-12-25T12:00:00.000Z') }, // +5d -> neither
        { userId: 'user_1', jobId: 'j4' }, // no deadline
        { userId: 'user_2', jobId: 'j5', deadlineAt: new Date('2026-12-21T00:00:00.000Z') } // other user
    ]);

    const summary = await countApplied('user_1', { appliedJobModel, now });
    assert.deepEqual(summary, {
        total: 4,
        closingSoon: 1,
        pastDeadline: 1
    });
});

test('listApplied sorts soonest deadline first with no-deadline jobs last', async () => {
    const appliedJobModel = createInMemoryAppliedJobModel([
        { userId: 'user_1', jobId: 'j_none', appliedAt: new Date('2026-12-20T10:00:00.000Z') },
        { userId: 'user_1', jobId: 'j_late', appliedAt: new Date('2026-12-19T10:00:00.000Z'), deadlineAt: new Date('2026-12-30T00:00:00.000Z') },
        { userId: 'user_1', jobId: 'j_soon', appliedAt: new Date('2026-12-18T10:00:00.000Z'), deadlineAt: new Date('2026-12-21T00:00:00.000Z') }
    ]);

    const result = await listApplied('user_1', { page: 1, limit: 10 }, { appliedJobModel });
    assert.deepEqual(result.items.map((i) => i.jobId), ['j_soon', 'j_late', 'j_none']);
    assert.equal(result.pagination.total, 3);
});

test('AppliedJob API enforces auth and supports POST, GET, GET /summary, and DELETE', async (t) => {
    const app = express();
    app.use(express.json());
    const auth = (req, res, next) => {
        req.user = { id: 'user_1' };
        next();
    };
    const controller = createAppliedJobController({
        markAppliedFn: async (userId, jobId) => ({ userId, jobId, appliedAt: '2026-12-20T00:00:00.000Z' }),
        listAppliedFn: async () => ({ items: [{ jobId: 'j1' }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
        countAppliedFn: async () => ({ total: 1, closingSoon: 1, pastDeadline: 0 }),
        removeAppliedFn: async (_userId, jobId) => ({ deleted: true, jobId })
    });
    app.post('/api/agents/applied', auth, controller.markAppliedHandler);
    app.get('/api/agents/applied/summary', auth, controller.summaryAppliedHandler);
    app.get('/api/agents/applied', auth, controller.listAppliedHandler);
    app.delete('/api/agents/applied/:jobId', auth, controller.removeAppliedHandler);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const postRes = await fetch(`${baseUrl}/api/agents/applied`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: 'j1' })
    });
    assert.equal(postRes.status, 200);
    const postBody = await postRes.json();
    assert.equal(postBody.appliedJob.jobId, 'j1');

    const summaryRes = await fetch(`${baseUrl}/api/agents/applied/summary`);
    assert.equal(summaryRes.status, 200);
    assert.deepEqual(await summaryRes.json(), { success: true, total: 1, closingSoon: 1, pastDeadline: 0 });

    const listRes = await fetch(`${baseUrl}/api/agents/applied`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.items.length, 1);

    const delRes = await fetch(`${baseUrl}/api/agents/applied/j1`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    assert.deepEqual(await delRes.json(), { success: true, deleted: true, jobId: 'j1' });
});
