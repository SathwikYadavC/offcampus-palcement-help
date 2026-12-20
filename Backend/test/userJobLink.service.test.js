const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
    linkJobsToUser,
    getLinkedJobIds,
    getLinkedJobs,
    markMatchProcessed,
    unlinkJobFromUser
} = require('../src/services/userJobLink.service');
const { backfillUserJobLinks } = require('../src/scripts/backfillUserJobLinks');
const { createJobDiscoveryController } = require('../src/controllers/jobDiscovery.controller');
const { runMatchingForUser } = require('../src/services/jobMatching.service');

function createInMemoryUserJobLinkModel(initial = []) {
    const store = [...initial];
    return {
        store,
        async findOneAndUpdate(filter, update) {
            const existing = store.find(
                (d) => String(d.userId) === String(filter.userId) && String(d.jobId) === String(filter.jobId)
            );
            if (existing) return existing;
            const created = {
                _id: `link_${store.length + 1}`,
                ...(update.$setOnInsert || {})
            };
            store.push(created);
            return created;
        },
        find(filter) {
            const matched = store.filter((d) => String(d.userId) === String(filter.userId));
            return {
                lean: async () => matched
            };
        },
        async updateMany(filter, update) {
            let modifiedCount = 0;
            const idSet = new Set((filter.jobId?.$in || []).map(String));
            for (const doc of store) {
                if (String(doc.userId) === String(filter.userId) && idSet.has(String(doc.jobId))) {
                    Object.assign(doc, update.$set || {});
                    modifiedCount += 1;
                }
            }
            return { modifiedCount };
        },
        async findOneAndDelete(filter) {
            const idx = store.findIndex(
                (d) => String(d.userId) === String(filter.userId) && String(d.jobId) === String(filter.jobId)
            );
            if (idx === -1) return null;
            const [removed] = store.splice(idx, 1);
            return removed;
        }
    };
}

test('linkJobsToUser is idempotent and enforces per-user job isolation in getLinkedJobs', async () => {
    const userJobLinkModel = createInMemoryUserJobLinkModel();
    const allJobs = [
        { _id: 'job_a', company: { name: 'Alpha' }, role: { title: 'Dev A' }, location: { remote: true } },
        { _id: 'job_b', company: { name: 'Beta' }, role: { title: 'Dev B' }, location: { remote: false } }
    ];
    const jobListingModel = {
        find(query) {
            const idSet = new Set((query._id?.$in || []).map(String));
            const filtered = allJobs.filter((j) => idSet.has(String(j._id)));
            return {
                sort() { return this; },
                skip() { return this; },
                async limit() { return filtered; }
            };
        },
        async countDocuments(query) {
            const idSet = new Set((query._id?.$in || []).map(String));
            return allJobs.filter((j) => idSet.has(String(j._id))).length;
        }
    };

    await linkJobsToUser('user_a', ['job_a'], { source: 'ai_finder', userJobLinkModel });
    await linkJobsToUser('user_a', ['job_a'], { source: 'manual_apply', userJobLinkModel });
    await linkJobsToUser('user_b', ['job_b'], { source: 'manual_apply', userJobLinkModel });

    assert.equal(userJobLinkModel.store.length, 2);

    const aIds = await getLinkedJobIds('user_a', { userJobLinkModel });
    assert.deepEqual(aIds, ['job_a']);

    const aJobs = await getLinkedJobs('user_a', {}, { userJobLinkModel, jobListingModel });
    assert.deepEqual(aJobs.jobs.map((j) => j._id), ['job_a']);

    const bJobs = await getLinkedJobs('user_b', {}, { userJobLinkModel, jobListingModel });
    assert.deepEqual(bJobs.jobs.map((j) => j._id), ['job_b']);

    const proc = await markMatchProcessed('user_a', ['job_a'], { userJobLinkModel });
    assert.equal(proc.updated, 1);
    assert.equal(userJobLinkModel.store[0].matchProcessed, true);

    const unlinkedWrongUser = await unlinkJobFromUser('user_b', 'job_a', { userJobLinkModel });
    assert.equal(unlinkedWrongUser.deleted, false);
    assert.equal(userJobLinkModel.store.length, 2);

    const unlinkedRightUser = await unlinkJobFromUser('user_a', 'job_a', { userJobLinkModel });
    assert.equal(unlinkedRightUser.deleted, true);
    assert.equal(userJobLinkModel.store.length, 1);
});

test('backfillUserJobLinks is safe and repeatable across matches, applied jobs, and resumes', async () => {
    const userJobLinkModel = createInMemoryUserJobLinkModel();
    const deps = {
        jobMatchModel: { find: () => ({ lean: async () => [{ userId: 'u1', jobId: 'j1' }] }) },
        appliedJobModel: { find: () => ({ lean: async () => [{ userId: 'u1', jobId: 'j1' }, { userId: 'u1', jobId: 'j2' }] }) },
        tailoredResumeModel: { find: () => ({ lean: async () => [{ userId: 'u2', jobId: 'j3' }] }) },
        userJobLinkModel
    };

    const first = await backfillUserJobLinks(deps);
    assert.equal(first.usersProcessed, 2);
    assert.equal(userJobLinkModel.store.length, 3);

    const second = await backfillUserJobLinks(deps);
    assert.equal(second.usersProcessed, 2);
    assert.equal(userJobLinkModel.store.length, 3);
});

test('jobDiscovery controller links discovered jobs to authenticated user and blocks cross-user GET /:id', async (t) => {
    const userJobLinkModel = createInMemoryUserJobLinkModel();
    const allJobs = [
        { _id: 'job_1', company: { name: 'Alpha' }, role: { title: 'Dev' }, applyUrl: 'https://alpha.example.com/1' }
    ];
    let currentUserId = 'user_a';

    const app = express();
    app.use(express.json());
    const auth = (req, _res, next) => {
        req.user = { id: currentUserId };
        next();
    };
    const controller = createJobDiscoveryController({
        discoverJobsFn: async () => ({ listings: [allJobs[0]], errors: [] }),
        upsertJobListingsFn: async () => ({ persisted: 1, inserted: 1, updated: 0, jobs: [allJobs[0]] }),
        linkJobsToUserFn: (uid, ids, opts) => linkJobsToUser(uid, ids, { ...opts, userJobLinkModel }),
        getLinkedJobsFn: (uid) => getLinkedJobs(uid, {}, {
            userJobLinkModel,
            jobListingModel: {
                find: (q) => ({
                    sort: () => ({
                        skip: () => ({
                            limit: async () => allJobs.filter((j) => (q._id?.$in || []).map(String).includes(String(j._id)))
                        })
                    })
                }),
                countDocuments: async (q) => allJobs.filter((j) => (q._id?.$in || []).map(String).includes(String(j._id))).length
            }
        }),
        getLinkedJobIdsFn: (uid) => getLinkedJobIds(uid, { userJobLinkModel }),
        getJobByIdFn: async (id) => allJobs.find((j) => j._id === id) || null
    });
    app.post('/api/agents/jobs/discover', auth, controller.triggerDiscovery);
    app.get('/api/agents/jobs', auth, controller.listJobs);
    app.get('/api/agents/jobs/:id', auth, controller.getJob);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const postRes = await fetch(`${baseUrl}/api/agents/jobs/discover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources: [{ type: 'url', url: 'https://alpha.example.com/1' }] })
    });
    assert.equal(postRes.status, 200);
    assert.equal(userJobLinkModel.store.length, 1);

    const listARes = await fetch(`${baseUrl}/api/agents/jobs`);
    assert.equal((await listARes.json()).jobs.length, 1);
    assert.equal((await fetch(`${baseUrl}/api/agents/jobs/job_1`)).status, 200);

    currentUserId = 'user_b';
    const listBRes = await fetch(`${baseUrl}/api/agents/jobs`);
    assert.equal((await listBRes.json()).jobs.length, 0);
    assert.equal((await fetch(`${baseUrl}/api/agents/jobs/job_1`)).status, 404);
});

test('runMatchingForUser only scores jobs linked to the authenticated user', async () => {
    const scoredIds = [];
    const result = await runMatchingForUser(
        'user_a',
        { jobIds: ['job_a', 'job_b'] },
        {
            candidateProfileModel: {
                async findOne() {
                    return { user: 'user_a', skills: { technical: ['Node.js'] }, experience: [] };
                }
            },
            getLinkedJobIdsFn: async () => ['job_a'],
            jobListingModel: {
                async find(query) {
                    const idSet = new Set((query._id?.$in || []).map(String));
                    return idSet.has('job_a')
                        ? [{ _id: 'job_a', role: { title: 'Dev' }, company: { name: 'Alpha' }, skills: { required: ['Node.js'] } }]
                        : [];
                }
            },
            matchJobsFn: async (_profile, jobs) => {
                scoredIds.push(...jobs.map((j) => j._id));
                return [];
            },
            upsertMatchesFn: async () => [],
            markMatchProcessedFn: async () => ({ updated: 1 })
        }
    );

    assert.deepEqual(scoredIds, ['job_a']);
    assert.equal(result.summary.total, 1);
});
