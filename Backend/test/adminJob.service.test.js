const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const {
    extractJobUrls,
    classifyOfficialJobUrl,
    parseWhatsappJobPosting,
    buildFallbackParsing
} = require('../src/agents/adminWhatsappJob.agent');
const {
    buildAdminJobListing,
    suggestUsersForJob,
    ingestWhatsappMessages,
    listSuggestions,
    listUserSuggestions,
    updateSuggestionStatus
} = require('../src/services/adminJob.service');
const { createAdminJobController } = require('../src/controllers/adminJob.controller');

const WORKDAY_URL = 'https://acme.wd5.myworkdayjobs.com/en-US/acme/job/Frontend-Engineer_BENGALURU';

function buildJob(overrides = {}) {
    return {
        _id: 'job_1',
        fingerprint: 'f'.repeat(64),
        company: { name: 'Acme' },
        role: { title: 'Frontend Engineer' },
        location: { city: 'Bengaluru', country: 'India', remote: false },
        employmentType: 'full_time',
        experienceLevel: 'mid',
        description: { raw: 'Build React and TypeScript interfaces with Node.js services.' },
        skills: { required: ['react', 'typescript'], preferred: ['node.js'], extractionSource: 'deterministic' },
        applyUrl: WORKDAY_URL,
        sourceUrl: WORKDAY_URL,
        ...overrides
    };
}

function buildProfile(overrides = {}) {
    return {
        user: 'user_1',
        targetJobProfiles: [{
            targetTitle: 'Frontend Engineer',
            alternativeTitles: ['React Developer', 'Software Engineer']
        }],
        preferredLocation: { city: 'Bengaluru', country: 'India', remote: false },
        skills: { technical: ['React', 'TypeScript', 'Node.js'], tools: [], languages: [] },
        experience: [{ role: 'Frontend Engineer' }],
        ...overrides
    };
}

function buildMatch(overrides = {}) {
    return {
        userId: 'user_1',
        jobId: 'job_1',
        score: 88,
        scoreBreakdown: { skills: 90, experience: 100, location: 80, preferences: 0, notes: [] },
        weights: { skills: 0.6667, experience: 0.2222, location: 0.1111, preferences: 0 },
        matchingSkills: { required: ['react'], preferred: ['node.js'] },
        missingSkills: { required: [], preferred: [] },
        explanation: 'Strong React and TypeScript overlap.',
        explanationSource: 'fallback',
        jobSkillsSource: 'deterministic',
        metadata: { computedAt: '2026-12-20T00:00:00Z', scoringVersion: '1.0.0' },
        ...overrides
    };
}

function makeCollectionStub(items) {
    let stored = [...items];
    return {
        find() {
            return Promise.resolve(stored);
        },
        findOneAndUpdate(filter, update) {
            const existing = stored.find((item) =>
                String(item.userId) === String(filter.userId) && String(item.jobId) === String(filter.jobId));
            if (existing) {
                Object.assign(existing, update.$set || {});
                return Promise.resolve(existing);
            }
            const created = { ...(update.$set || {}), ...(update.$setOnInsert || {}), _id: `s_${stored.length + 1}` };
            stored.push(created);
            return Promise.resolve(created);
        }
    };
}

test('extractJobUrls cleans punctuation, dedupes, and respects maxUrls', () => {
    const text = [
        'Hiring Frontend Engineer.',
        `Apply here: ${WORKDAY_URL}.`,
        `Also: ${WORKDAY_URL}`,
        'Seecond: https://acme.wd5.myworkdayjobs.com/en-US/acme/job/Backend-Engineer_MUMBAI',
        'http://example.com/insecure'
    ].join('\n');

    const urls = extractJobUrls(text, { maxUrls: 3 });
    assert.equal(urls.length, 3);
    assert.equal(urls[0], WORKDAY_URL);
    assert.equal(urls.filter((u) => u === WORKDAY_URL).length, 1, 'duplicate URL is removed');
    assert.ok(urls[1].endsWith('/Backend-Engineer_MUMBAI'));
    assert.equal(urls[2], 'http://example.com/insecure');

    const capped = extractJobUrls(text, { maxUrls: 2 });
    assert.equal(capped.length, 2);
});

test('classifyOfficialJobUrl verifies ATS links and rejects aggregators/shortenors/http', () => {
    const verified = classifyOfficialJobUrl(WORKDAY_URL);
    assert.equal(verified.ok, true);
    assert.equal(verified.status, 'verified');
    assert.equal(verified.host, 'acme.wd5.myworkdayjobs.com');

    const greenhouse = classifyOfficialJobUrl('https://boards.greenhouse.io/acme/jobs/123');
    assert.equal(greenhouse.status, 'verified');

    const configured = classifyOfficialJobUrl('https://careers.example.com/jobs/1', {
        officialDomains: ['example.com']
    });
    assert.equal(configured.status, 'verified');

    const unknown = classifyOfficialJobUrl('https://jobs.unknowncompany.com/apply/1');
    assert.equal(unknown.ok, true);
    assert.equal(unknown.status, 'unverified');

    for (const bad of [
        'https://www.naukri.com/job-listings-1',
        'https://jooble.org/job/1',
        'https://bit.ly/abc',
        'http://acme.wd5.myworkdayjobs.com/job/1'
    ]) {
        const result = classifyOfficialJobUrl(bad);
        assert.equal(result.ok, false, bad);
        assert.equal(result.status, 'rejected', bad);
    }
});

test('buildFallbackParsing extracts title, company, India location, and deterministic skills', () => {
    const parsed = buildFallbackParsing({
        rawText: 'Hiring: Frontend Engineer at Acme Technologies, Bengaluru. Apply below.',
        applyUrl: WORKDAY_URL,
        jdText: 'We need React, TypeScript and Node.js. Full time role in Bengaluru, India.'
    });

    assert.match(parsed.title, /Frontend Engineer/);
    assert.match(parsed.company, /Acme Technologies/);
    assert.match(parsed.location, /Bengaluru/);
    assert.equal(parsed.remote, false);
    assert.equal(parsed.employmentType, 'full_time');
    assert.ok(parsed.requiredSkills.length > 0);
    assert.equal(parsed.parseSource, undefined);
});

test('parseWhatsappJobPosting falls back safely when Gemini is unavailable', async () => {
    const parsed = await parseWhatsappJobPosting({
        rawText: 'Hiring: Backend Engineer at Acme, Hyderabad. Apply: ' + WORKDAY_URL,
        applyUrl: WORKDAY_URL,
        jdText: 'Work with Node.js, MongoDB and Docker. Full time position in Hyderabad, India.',
        aiClient: {
            interactions: {
                async create() {
                    throw new Error('offline');
                }
            }
        }
    });

    assert.match(parsed.title, /Backend Engineer/);
    assert.match(parsed.company, /Acme/);
    assert.match(parsed.location, /Hyderabad/);
    assert.ok(parsed.requiredSkills.includes('node.js'));
    assert.equal(parsed.parseSource, 'fallback');
});

test('buildAdminJobListing keeps the exact official apply URL and uses a whatsapp_official source', async () => {
    const parsed = {
        ...buildFallbackParsing({
            rawText: 'Hiring: Frontend Engineer at Acme, Bengaluru',
            applyUrl: WORKDAY_URL,
            jdText: 'React and TypeScript required. Bengaluru, India.'
        }),
        parseSource: 'fallback'
    };

    const listing = await buildAdminJobListing({
        applyUrl: WORKDAY_URL,
        jdText: 'React and TypeScript required. Bengaluru, India.',
        parsed,
        sourceChannel: 'Official Jobs Channel',
        rawText: 'Hiring: Frontend Engineer at Acme, Bengaluru'
    });

    assert.equal(listing.applyUrl, WORKDAY_URL);
    assert.equal(listing.sourceUrl, WORKDAY_URL);
    assert.equal(listing.source.type, 'url');
    assert.equal(listing.source.name, 'whatsapp_official/Official Jobs Channel');
    assert.equal(listing.company.name, 'Acme');
    assert.equal(listing.location.city, 'Bengaluru');
    assert.equal(listing.location.country, 'India');
    assert.ok(listing.skills.required.includes('react'));
    assert.ok(listing.extractionConfidence > 0);
});

test('suggestUsersForJob filters by role/location and persists qualified suggestions', async () => {
    const qualifiedProfile = buildProfile();
    const wrongRole = buildProfile({
        user: 'user_2',
        targetJobProfiles: [{ targetTitle: 'Data Scientist', alternativeTitles: [] }]
    });
    const wrongLocation = buildProfile({
        user: 'user_3',
        preferredLocation: { city: 'New York', country: 'United States', remote: false }
    });

    const suggestions = makeCollectionStub([]);
    const users = {
        find(filter) {
            return Promise.resolve([{ _id: 'user_1', username: 'candidate', email: 'c@example.com' }]);
        }
    };

    const result = await suggestUsersForJob(buildJob(), { minScore: 60 }, {
        candidateProfileModel: { find: () => Promise.resolve([qualifiedProfile, wrongRole, wrongLocation]) },
        userModel: users,
        jobSuggestionModel: suggestions,
        matchJobFn: async () => buildMatch()
    });

    assert.equal(result.evaluated, 3);
    assert.equal(result.eligible, 1);
    assert.equal(result.suggestions.length, 1);
    assert.equal(result.suggestions[0].user.username, 'candidate');
    assert.equal(result.skipped.some((s) => /Role does not match/.test(s.reason)), true);
    assert.equal(result.skipped.some((s) => /Location preference/.test(s.reason)), true);
});

test('ingestWhatsappMessages rejects aggregator links and ingests official links with suggestions', async () => {
    const rawText = [
        'Hiring: Frontend Engineer at Acme, Bengaluru.',
        WORKDAY_URL,
        'Also see https://www.naukri.com/job-listings-acme-frontend'
    ].join('\n');

    const jdText = 'React and TypeScript required. Full time role in Bengaluru, India.';
    const parsed = {
        ...buildFallbackParsing({ rawText, applyUrl: WORKDAY_URL, jdText }),
        parseSource: 'fallback'
    };

    const result = await ingestWhatsappMessages({ rawText, minScore: 60 }, {
        extractJobUrlsFn: (text, opts) => extractJobUrls(text, opts),
        classifyUrlFn: classifyOfficialJobUrl,
        extractJobDescriptionFromUrlFn: async () => jdText,
        parsePostingFn: async () => parsed,
        buildListingFn: async () => buildJob(),
        upsertJobListingsFn: async () => ({ created: 1, updated: 0 }),
        jobListingModel: { findOne: () => ({ lean: () => Promise.resolve(buildJob()) }) },
        suggestUsersForJobFn: async () => ({
            evaluated: 1,
            eligible: 1,
            suggestions: [{ _id: 's_1', userId: 'user_1', score: 88 }],
            skipped: [],
            failed: []
        })
    });

    assert.equal(result.totalLinks, 2);
    assert.equal(result.ingested, 1);
    assert.equal(result.rejected, 1);
    assert.equal(result.failed, 0);

    const official = result.results.find((r) => r.status === 'ingested');
    assert.equal(official.applyUrl || official.job.applyUrl, WORKDAY_URL);
    assert.equal(official.domainStatus, 'verified');
    assert.equal(official.suggestions.length, 1);

    const aggregator = result.results.find((r) => r.status === 'rejected');
    assert.match(aggregator.reason, /Aggregator or shortener/);
});

test('listSuggestions and updateSuggestionStatus apply filters and validate status', async () => {
    const fakeDoc = { _id: 's_1', score: 88 };
    const chain = {
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        populate() { return this; },
        then(resolve) { return Promise.resolve([fakeDoc]).then(resolve); }
    };
    let linked = null;
    let matched = null;
    const model = {
        find() { return chain; },
        countDocuments() { return Promise.resolve(1); },
        findById() {
            return Promise.resolve({ _id: 's_1', userId: 'user_1', jobId: 'job_1', status: 'new' });
        },
        findByIdAndUpdate(id, update) {
            assert.equal(update.$set.status, updateStatusExpected);
            return Promise.resolve({ _id: id, status: update.$set.status });
        }
    };
    let updateStatusExpected = 'sent';
    const deps = {
        jobSuggestionModel: model,
        linkJobsToUserFn: async (userId, jobIds, opts) => {
            linked = { userId, jobIds, source: opts.source };
        },
        runMatchingForUserFn: async (userId, opts) => {
            matched = { userId, jobIds: opts.jobIds };
        }
    };

    const listed = await listSuggestions({ status: 'new', minScore: 60, page: 1, limit: 10 }, {
        jobSuggestionModel: model
    });
    assert.equal(listed.items.length, 1);
    assert.equal(listed.pagination.total, 1);

    const updated = await updateSuggestionStatus('s_1', 'sent', deps);
    assert.equal(updated.status, 'sent');
    assert.deepEqual(linked, { userId: 'user_1', jobIds: ['job_1'], source: 'whatsapp_official' });
    assert.deepEqual(matched, { userId: 'user_1', jobIds: ['job_1'] });

    updateStatusExpected = 'dismissed';
    const dismissed = await updateSuggestionStatus('s_1', 'dismissed', deps);
    assert.equal(dismissed.status, 'dismissed');

    await assert.rejects(
        updateSuggestionStatus('s_1', 'unknown', deps),
        /Invalid suggestion status/
    );
});

test('listUserSuggestions only returns sent suggestions for the given user', async () => {
    let capturedFilter = null;
    const chain = {
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        populate() { return this; },
        then(resolve) { return Promise.resolve([{ _id: 's_1', score: 88 }]).then(resolve); }
    };
    const model = {
        find(filter) {
            capturedFilter = filter;
            return chain;
        },
        countDocuments(filter) {
            capturedFilter = filter;
            return Promise.resolve(1);
        }
    };

    const result = await listUserSuggestions('user_1', { page: 1, limit: 10 }, {
        jobSuggestionModel: model
    });

    assert.deepEqual(capturedFilter, { userId: 'user_1', status: 'sent' });
    assert.equal(result.items.length, 1);
    assert.equal(result.pagination.total, 1);
});

test('GET /api/agents/suggestions enforces auth and returns the current user suggestions', async (t) => {
    let authenticated = false;
    const app = express();
    app.use(express.json());

    const auth = (req, res, next) => {
        if (!authenticated) {
            return res.status(401).json({ message: 'Unauthorized: No token provided' });
        }
        req.user = { id: 'user_1' };
        next();
    };

    let capturedUserId = null;
    const controller = createAdminJobController({
        listUserSuggestionsFn: async (userId) => {
            capturedUserId = userId;
            return { items: [{ _id: 's_1', score: 88 }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } };
        }
    });
    app.get('/api/agents/suggestions', auth, controller.listMySuggestions);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const unauth = await fetch(`${baseUrl}/api/agents/suggestions`);
    assert.equal(unauth.status, 401);

    authenticated = true;
    const res = await fetch(`${baseUrl}/api/agents/suggestions`);
    assert.equal(res.status, 200);
    const payload = await res.json();
    assert.equal(payload.success, true);
    assert.equal(payload.items.length, 1);
    assert.equal(capturedUserId, 'user_1');
});
