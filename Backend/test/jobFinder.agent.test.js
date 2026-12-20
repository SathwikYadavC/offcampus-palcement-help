const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
    deriveProfileQuery,
    buildSearchPlan,
    matchesTargetRole,
    evaluateLocationEligibility,
    matchesLocationPreference,
    findJobLinksForProfile,
    discoverJobsForProfile
} = require('../src/agents/jobFinder.agent');
const { createJobDiscoveryController } = require('../src/controllers/jobDiscovery.controller');
const {
    createJobFinderController,
    findStoredAdminJobsForProfile
} = require('../src/controllers/jobFinder.controller');

test('deriveProfileQuery derives role, top 5 skills, and preferred location', () => {
    const query = deriveProfileQuery({
        targetJobProfiles: [{ targetTitle: 'Backend Developer' }],
        experience: [{ role: 'Old Experience Title' }],
        skills: { technical: ['Node.js', 'Express', 'MongoDB', 'Redis', 'Docker', 'AWS'] },
        preferredLocation: { city: 'Bengaluru', country: 'India', remoteOnly: false }
    });
    assert.equal(query.role, 'Backend Developer');
    assert.deepEqual(query.skills, ['Node.js', 'Express', 'MongoDB', 'Redis', 'Docker']);
    assert.equal(query.location, 'Bengaluru, India');
});

test('findJobLinksForProfile parses and deduplicates valid Indian job URLs', async () => {
    const mockAi = {
        models: {
            async generateContent() {
                return {
                    text: JSON.stringify({
                        jobs: [
                            {
                                title: 'Node.js Developer',
                                company: 'Acme India',
                                location: 'Bengaluru',
                                url: 'https://www.naukri.com/job-listings-1',
                                source: 'naukri.com'
                            },
                            {
                                title: 'Node.js Developer Duplicate',
                                company: 'Acme India',
                                location: 'Bengaluru',
                                url: 'https://www.naukri.com/job-listings-1',
                                source: 'naukri.com'
                            }
                        ]
                    })
                };
            }
        }
    };

    const result = await findJobLinksForProfile(
        { experience: [{ role: 'Node.js Developer' }], skills: { technical: ['Node.js'] } },
        { aiClient: mockAi }
    );
    assert.equal(result.jobs.length, 1);
    assert.equal(result.jobs[0].source, 'naukri.com');
});

test('POST /api/agents/job-finder/find returns 404 when profile missing and 200 when found', async (t) => {
    let profile = null;
    const app = express();
    app.use(express.json());
    let capturedQuery = null;
    const controller = createJobFinderController({
        candidateProfileModel: {
            findOne: (q) => {
                capturedQuery = q;
                return { lean: async () => profile };
            }
        },
        findJobLinksFn: async () => ({
            jobs: [{ title: 'SDE-1', company: 'Flipkart', location: 'Bengaluru', url: 'https://careers.flipkart.com/1', source: 'flipkart' }],
            query: { role: 'SDE-1', skills: ['Node.js'], location: 'Bengaluru' }
        })
    });
    app.post('/api/agents/job-finder/find', (req, _res, next) => {
        req.user = { id: 'u1' };
        next();
    }, controller.findJobs);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const missingRes = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(missingRes.status, 404);

    profile = { _id: 'p1', userId: 'u1' };
    const okRes = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(okRes.status, 200);
    assert.deepEqual(capturedQuery, { user: 'u1' });
    const body = await okRes.json();
    assert.equal(body.jobs.length, 1);
    assert.equal(body.jobs[0].company, 'Flipkart');
});

test('buildSearchPlan uses targetJobProfiles and verified skills without mixing skillsToDevelop', () => {
    const plan = buildSearchPlan({
        skills: { technical: ['Node.js', 'MongoDB'], languages: ['JavaScript'] },
        targetJobProfiles: [{
            targetTitle: 'Backend Developer',
            alternativeTitles: ['API Engineer'],
            requiredSkills: ['Node.js', 'Express.js'],
            skillsToDevelop: ['Rust', 'Kubernetes'],
            preferredLocations: ['Hyderabad']
        }]
    });
    assert.equal(plan.role, 'Backend Developer');
    assert.ok(plan.queries.includes('Backend Developer'));
    assert.ok(plan.queries.includes('API Engineer'));
    assert.ok(!plan.skillKeywords.includes('rust'));
    assert.ok(!plan.skillKeywords.includes('kubernetes'));
});

test('discoverJobsForProfile handles partial source failure, deduplicates, and ranks by relevance', async () => {
    const mockDiscover = async (sources) => {
        const src = sources[0];
        if (src.name === 'jobicy') {
            return { listings: [], errors: [{ message: 'Jobicy 503' }] };
        }
        if (src.name === 'remotive') {
            return {
                listings: [
                    {
                        fingerprint: 'fp_node',
                        role: { title: 'Node.js Backend Developer' },
                        company: { name: 'Alpha' },
                        description: { raw: 'Node.js and MongoDB APIs' },
                        location: { remote: true }
                    },
                    {
                        fingerprint: 'fp_other',
                        role: { title: 'Sales Manager' },
                        company: { name: 'Beta' },
                        description: { raw: 'B2B sales' },
                        location: { remote: false }
                    }
                ],
                errors: []
            };
        }
        if (src.name === 'arbeitnow') {
            return {
                listings: [
                    {
                        fingerprint: 'fp_node',
                        role: { title: 'Node.js Backend Developer' },
                        company: { name: 'Alpha' },
                        description: { raw: 'Node.js and MongoDB APIs' },
                        location: { remote: true }
                    }
                ],
                errors: []
            };
        }
        return { listings: [], errors: [] };
    };

    const result = await discoverJobsForProfile(
        {
            skills: { technical: ['Node.js', 'MongoDB'] },
            targetJobProfiles: [{ targetTitle: 'Backend Developer' }]
        },
        { discoverJobsFn: mockDiscover }
    );

    assert.equal(result.diagnostics.successfulSources.length, 3);
    assert.deepEqual(result.diagnostics.failedSources, ['jobicy']);
    assert.equal(result.diagnostics.duplicatesRemoved, 1);
    assert.equal(result.listings.length, 1);
    assert.equal(result.listings[0].fingerprint, 'fp_node');
});

test('POST /api/agents/job-finder/find persists, links UserJobLink, matches, and returns 502 if all sources fail', async (t) => {
    let mode = 'all_fail';
    const linkedCalls = [];
    const matchedCalls = [];

    const app = express();
    app.use(express.json());
    const controller = createJobFinderController({
        candidateProfileModel: {
            findOne: () => ({ lean: async () => ({ user: 'u1', skills: { technical: ['Node.js'] } }) })
        },
        findStoredJobsFn: async () => [],
        discoverJobsForProfileFn: async () => {
            if (mode === 'all_fail') {
                return {
                    listings: [],
                    query: { role: 'Backend Developer' },
                    diagnostics: {
                        queryCount: 1,
                        sourcesAttempted: ['remotive', 'jobicy'],
                        successfulSources: [],
                        failedSources: ['remotive', 'jobicy'],
                        sourceErrors: [{ source: 'remotive', message: 'down' }],
                        rawCount: 0,
                        validCount: 0,
                        duplicatesRemoved: 0
                    }
                };
            }
            return {
                listings: [{ fingerprint: 'fp_1', role: { title: 'Node Dev' }, company: { name: 'Acme' } }],
                query: { role: 'Backend Developer' },
                diagnostics: {
                    queryCount: 1,
                    sourcesAttempted: ['remotive'],
                    successfulSources: ['remotive'],
                    failedSources: [],
                    sourceErrors: [],
                    rawCount: 1,
                    validCount: 1,
                    duplicatesRemoved: 0
                }
            };
        },
        upsertJobListingsFn: async () => ({ persisted: 1, inserted: 1, updated: 0 }),
        jobListingModel: {
            find: () => ({ lean: async () => [{ _id: 'job_1', fingerprint: 'fp_1', role: { title: 'Node Dev' } }] })
        },
        linkJobsToUserFn: async (uid, ids, opts) => {
            linkedCalls.push({ uid, ids, opts });
            return { linked: ids.length };
        },
        runMatchingForUserFn: async (uid, opts) => {
            matchedCalls.push({ uid, opts });
            return { matches: [{ jobId: 'job_1', score: 85 }], summary: { matched: 1 } };
        }
    });
    app.post('/api/agents/job-finder/find', (req, _res, next) => {
        req.user = { id: 'u1' };
        next();
    }, controller.findJobs);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const failRes = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(failRes.status, 502);

    mode = 'ok';
    const okRes = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.persisted, 1);
    assert.equal(body.linked, 1);
    assert.equal(body.matched, 1);
    assert.equal(linkedCalls[0].opts.source, 'ai_finder');
    assert.deepEqual(matchedCalls[0].opts.jobIds, ['job_1']);
});

test('findStoredAdminJobsForProfile returns only role/location-matching WhatsApp jobs', async () => {
    const jobs = [
        {
            _id: 'admin_1',
            fingerprint: 'fp_admin',
            role: { title: 'Full Stack Developer' },
            location: { city: 'Bengaluru', country: 'India', remote: false },
            source: { type: 'url', name: 'whatsapp_official/Official Jobs Channel' }
        },
        {
            _id: 'admin_2',
            fingerprint: 'fp_wrong_role',
            role: { title: 'Sales Manager' },
            location: { city: 'Bengaluru', country: 'India', remote: false }
        },
        {
            _id: 'admin_3',
            fingerprint: 'fp_wrong_location',
            role: { title: 'Full Stack Developer' },
            location: { city: 'London', country: 'United Kingdom', remote: false }
        }
    ];
    const jobListingModel = {
        find(query) {
            assert.equal(query['source.name'].$regex, '^whatsapp_official');
            return {
                sort() { return this; },
                limit() { return this; },
                lean: async () => jobs
            };
        }
    };

    const result = await findStoredAdminJobsForProfile({
        targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }],
        preferredLocation: { country: 'India', city: 'Bengaluru' }
    }, { jobListingModel });

    assert.deepEqual(result.map((job) => job._id), ['admin_1']);
});

test('POST /api/agents/job-finder/find serves admin-ingested jobs even when live sources fail', async (t) => {
    const linkedCalls = [];
    const matchedCalls = [];
    const adminJob = {
        _id: 'admin_1',
        fingerprint: 'fp_admin',
        role: { title: 'Full Stack Developer' },
        company: { name: 'Acme India' },
        location: { city: 'Bengaluru', country: 'India' }
    };

    const app = express();
    app.use(express.json());
    const controller = createJobFinderController({
        candidateProfileModel: {
            findOne: () => ({
                lean: async () => ({
                    user: 'u1',
                    targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }],
                    preferredLocation: { country: 'India', city: 'Bengaluru' }
                })
            })
        },
        discoverJobsForProfileFn: async () => ({
            listings: [],
            query: { role: 'Full Stack Developer' },
            diagnostics: {
                queryCount: 1,
                sourcesAttempted: ['remotive'],
                successfulSources: [],
                failedSources: ['remotive'],
                sourceErrors: [{ source: 'remotive', message: 'down' }],
                rawCount: 0,
                validCount: 0,
                duplicatesRemoved: 0
            }
        }),
        findStoredJobsFn: async () => [adminJob],
        linkJobsToUserFn: async (uid, ids, opts) => {
            linkedCalls.push({ uid, ids, opts });
            return { linked: ids.length };
        },
        runMatchingForUserFn: async (uid, opts) => {
            matchedCalls.push({ uid, opts });
            return { matches: [{ jobId: 'admin_1', score: 88 }], summary: { matched: 1 } };
        }
    });
    app.post('/api/agents/job-finder/find', (req, _res, next) => {
        req.user = { id: 'u1' };
        next();
    }, controller.findJobs);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const response = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.jobs.length, 1);
    assert.equal(body.jobs[0]._id, 'admin_1');
    assert.equal(body.stored, 1);
    assert.deepEqual(linkedCalls, [
        { uid: 'u1', ids: ['admin_1'], opts: { source: 'whatsapp_official' } }
    ]);
    assert.deepEqual(matchedCalls[0].opts.jobIds, ['admin_1']);
});

test('strict role filter accepts only Full Stack roles and rejects unrelated roles even if skills match', () => {
    const sampleListings = [
        { role: { title: 'Full Stack Developer' }, description: { raw: 'React and Node.js' } },
        { role: { title: 'Full-Stack Engineer' }, description: { raw: 'TypeScript and Postgres' } },
        { role: { title: 'Junior Full Stack Developer' }, description: { raw: 'JavaScript web apps' } },
        { role: { title: 'Backend Developer' }, description: { raw: 'Node.js, Express, MongoDB' } },
        { role: { title: 'Data Analyst' }, description: { raw: 'Python, SQL, Excel' } },
        { role: { title: 'Java Trainer' }, description: { raw: 'Teach Java and full stack bootcamp' } },
        { role: { title: 'Marketing Executive' }, description: { raw: 'Digital campaigns' } },
        { role: { title: 'Python Instructor' }, description: { raw: 'Full stack curriculum teaching' } }
    ];

    const kept = sampleListings.filter((l) => matchesTargetRole(l, 'Full Stack Developer'));
    assert.deepEqual(
        kept.map((j) => j.role.title),
        ['Full Stack Developer', 'Full-Stack Engineer', 'Junior Full Stack Developer']
    );
});

test('discoverJobsForProfile returns empty list when target role is missing or when all jobs are irrelevant', async () => {
    const missingRoleRes = await discoverJobsForProfile(
        { skills: { technical: ['React', 'Node.js'] }, targetJobProfiles: [] },
        { discoverJobsFn: async () => { throw new Error('Should not call providers'); } }
    );
    assert.equal(missingRoleRes.targetRoleMissing, true);
    assert.deepEqual(missingRoleRes.listings, []);

    const irrelevantRes = await discoverJobsForProfile(
        {
            skills: { technical: ['React', 'Node.js'] },
            targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }]
        },
        {
            discoverJobsFn: async () => ({
                listings: [
                    { fingerprint: 'fp_m', role: { title: 'Marketing Executive' }, description: { raw: 'SEO' } },
                    { fingerprint: 'fp_d', role: { title: 'Data Analyst' }, description: { raw: 'SQL' } }
                ],
                errors: []
            })
        }
    );
    assert.equal(irrelevantRes.targetRoleMissing, false);
    assert.deepEqual(irrelevantRes.listings, []);
    assert.equal(irrelevantRes.diagnostics.rawCount, 8);
    assert.equal(irrelevantRes.diagnostics.validCount, 2);
    assert.equal(irrelevantRes.diagnostics.roleMatchedCount, 0);
});

test('GET /api/agents/jobs enforces current target role, handles missing role, and switches cleanly on role change', async (t) => {
    const profiles = {
        user_a: { user: 'user_a', targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }] },
        user_b: { user: 'user_b', targetJobProfiles: [{ targetTitle: 'Frontend Developer' }] },
        user_no_role: { user: 'user_no_role', targetJobProfiles: [] }
    };
    const linkedJobs = [
        { _id: 'j1', role: { title: 'Full Stack Developer' }, description: { raw: 'MERN' } },
        { _id: 'j2', role: { title: 'Frontend Developer' }, description: { raw: 'React' } },
        { _id: 'j3', role: { title: 'Data Analyst' }, description: { raw: 'SQL' } }
    ];

    let activeUser = 'user_a';
    const app = express();
    const controller = createJobDiscoveryController({
        candidateProfileModel: {
            findOne: ({ user }) => ({ lean: async () => profiles[user] || null })
        },
        getLinkedJobsFn: async () => ({
            jobs: linkedJobs,
            pagination: { page: 1, limit: 20, total: linkedJobs.length, totalPages: 1 }
        })
    });
    app.get('/api/agents/jobs', (req, _res, next) => {
        req.user = { id: activeUser };
        next();
    }, controller.listJobs);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // user_a sees only Full Stack Developer (old Data Analyst & Frontend excluded)
    const resA = await (await fetch(`${baseUrl}/api/agents/jobs`)).json();
    assert.deepEqual(resA.jobs.map((j) => j.role.title), ['Full Stack Developer']);
    assert.equal(resA.targetRole, 'Full Stack Developer');

    // user_b sees only Frontend Developer
    activeUser = 'user_b';
    const resB = await (await fetch(`${baseUrl}/api/agents/jobs`)).json();
    assert.deepEqual(resB.jobs.map((j) => j.role.title), ['Frontend Developer']);

    // Changing user_a's target role updates the feed immediately
    profiles.user_a.targetJobProfiles = [{ targetTitle: 'Frontend Developer' }];
    activeUser = 'user_a';
    const resAChanged = await (await fetch(`${baseUrl}/api/agents/jobs`)).json();
    assert.deepEqual(resAChanged.jobs.map((j) => j.role.title), ['Frontend Developer']);

    // Missing target role returns empty feed with targetRoleMissing flag
    activeUser = 'user_no_role';
    const resNoRole = await (await fetch(`${baseUrl}/api/agents/jobs`)).json();
    assert.equal(resNoRole.targetRoleMissing, true);
    assert.deepEqual(resNoRole.jobs, []);
});

test('evaluateLocationEligibility strictly enforces India, worldwide remote, foreign restrictions, remoteOnly, and unknown', () => {
    const indiaAll = { preferredLocation: { country: 'India', city: '', remoteOnly: false } };
    const indiaRemoteOnly = { preferredLocation: { country: 'India', city: '', remoteOnly: true } };

    // India & Indian city accepted
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { country: 'India', remote: false } }, indiaAll).eligible, true);
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { city: 'Bengaluru', remote: false } }, indiaAll).eligible, true);
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { city: 'Hybrid - Hyderabad', country: 'India', remote: false } }, indiaAll).eligible, true);

    // Worldwide remote accepted
    const ww = evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { country: 'Worldwide', remote: true } }, indiaAll);
    assert.equal(ww.eligible, true);
    assert.equal(ww.status, 'eligible_worldwide');

    // Canada, Mexico, Brazil, foreign remote restricted rejected
    for (const badLoc of [
        { role: { title: 'Full Stack Developer - Canada' }, location: { country: 'Canada', remote: true } },
        { role: { title: 'Full Stack Developer - Mexico' }, location: { country: 'Mexico', remote: true } },
        { role: { title: 'Full Stack Developer - Brazil' }, location: { country: 'Brazil', remote: true } },
        { role: { title: 'Remote Full Stack Developer' }, location: { country: 'USA only', remote: true } }
    ]) {
        const res = evaluateLocationEligibility(badLoc, indiaAll);
        assert.equal(res.eligible, false, `Should reject ${badLoc.role.title} / ${badLoc.location.country}`);
        assert.equal(res.status, 'rejected_location');
    }

    // Bare "Remote" or missing location is classified as unknown (NOT eligible)
    const bareRemote = evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { remote: true } }, indiaAll);
    assert.equal(bareRemote.eligible, false);
    assert.equal(bareRemote.status, 'unknown');

    const missingLoc = evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: {} }, indiaAll);
    assert.equal(missingLoc.eligible, false);
    assert.equal(missingLoc.status, 'unknown');

    // Only remote enabled excludes onsite & hybrid India
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { city: 'Bengaluru', country: 'India', remote: false } }, indiaRemoteOnly).eligible, false);
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer (Hybrid)' }, location: { city: 'Hyderabad', country: 'India', remote: true } }, indiaRemoteOnly).eligible, false);
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { country: 'India', remote: true } }, indiaRemoteOnly).eligible, true);
    assert.equal(evaluateLocationEligibility({ role: { title: 'Full Stack Developer' }, location: { country: 'Worldwide', remote: true } }, indiaRemoteOnly).eligible, true);

    // Location preference change: Canada user now accepts Canada and rejects India
    const canadaUser = { preferredLocation: { country: 'Canada', remoteOnly: false } };
    assert.equal(matchesLocationPreference({ role: { title: 'Full Stack Developer - Canada' }, location: { country: 'Canada', remote: true } }, canadaUser), true);
    assert.equal(matchesLocationPreference({ role: { title: 'Full Stack Developer' }, location: { country: 'India', remote: false } }, canadaUser), false);
});

test('GET /api/agents/jobs filters out existing saved jobs with incompatible locations', async (t) => {
    const profile = {
        user: 'user_india',
        targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }],
        preferredLocation: { country: 'India', remoteOnly: false }
    };
    const linkedJobs = [
        { _id: 'j_in', role: { title: 'Full Stack Developer' }, location: { city: 'Bengaluru', country: 'India', remote: false } },
        { _id: 'j_ww', role: { title: 'Full Stack Engineer' }, location: { country: 'Worldwide', remote: true } },
        { _id: 'j_ca', role: { title: 'Full Stack Developer - Canada' }, location: { country: 'Canada', remote: true } },
        { _id: 'j_mx', role: { title: 'Full Stack Developer - Mexico' }, location: { country: 'Mexico', remote: true } },
        { _id: 'j_br', role: { title: 'Full Stack Developer - Brazil' }, location: { country: 'Brazil', remote: true } },
        { _id: 'j_unk', role: { title: 'Full Stack Developer' }, location: { remote: true } }
    ];

    const app = express();
    const controller = createJobDiscoveryController({
        candidateProfileModel: { findOne: () => ({ lean: async () => profile }) },
        getLinkedJobsFn: async () => ({
            jobs: linkedJobs,
            pagination: { page: 1, limit: 20, total: linkedJobs.length, totalPages: 1 }
        })
    });
    app.get('/api/agents/jobs', (req, _res, next) => { req.user = { id: 'user_india' }; next(); }, controller.listJobs);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const body = await (await fetch(`${baseUrl}/api/agents/jobs`)).json();
    assert.deepEqual(body.jobs.map((j) => j._id), ['j_in', 'j_ww']);

    // Changing preferredLocation to Canada updates the feed immediately
    profile.preferredLocation = { country: 'Canada', remoteOnly: false };
    const canadaBody = await (await fetch(`${baseUrl}/api/agents/jobs`)).json();
    assert.deepEqual(canadaBody.jobs.map((j) => j._id), ['j_ww', 'j_ca']);
});
