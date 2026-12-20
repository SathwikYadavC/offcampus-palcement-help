const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const { JobMatchSchema } = require('../src/agents/schemas/jobMatch.schema');
const {
    JobMatchingError,
    scoreSkills,
    scoreExperience,
    scoreLocation,
    scorePreferences,
    computeScore,
    rankMatches,
    buildFallbackExplanation,
    generateExplanation,
    matchJobs
} = require('../src/agents/jobMatching.agent');
const {
    upsertMatches,
    runMatchingForUser
} = require('../src/services/jobMatching.service');
const { createJobMatchingController } = require('../src/controllers/jobMatching.controller');

function buildValidMatch(overrides = {}) {
    return {
        userId: 'user_1',
        jobId: 'job_1',
        score: 82,
        scoreBreakdown: {
            skills: 80,
            experience: 100,
            location: 70,
            preferences: 0
        },
        weights: {
            skills: 0.6667,
            experience: 0.2222,
            location: 0.1111,
            preferences: 0
        },
        matchingSkills: { required: ['javascript', 'node.js'], preferred: [] },
        missingSkills: { required: ['docker'], preferred: [] },
        explanation: 'Strong match on JavaScript and Node.js; missing Docker.',
        explanationSource: 'gemini',
        jobSkillsSource: 'deterministic',
        metadata: {
            computedAt: '2026-12-19T12:00:00Z',
            scoringVersion: '1.0.0'
        },
        ...overrides
    };
}

// --- 1. Schema Tests ---

test('JobMatchSchema validates a full match and rejects invalid score/weights/enum', () => {
    const valid = JobMatchSchema.parse(buildValidMatch());
    assert.equal(valid.score, 82);
    assert.equal(valid.explanationSource, 'gemini');

    assert.throws(() => JobMatchSchema.parse(buildValidMatch({ score: 105 })));
    assert.throws(() => JobMatchSchema.parse(buildValidMatch({ score: -1 })));
    assert.throws(() => JobMatchSchema.parse(buildValidMatch({ explanationSource: 'other' })));

    const missingWeights = buildValidMatch();
    delete missingWeights.weights;
    assert.throws(() => JobMatchSchema.parse(missingWeights));
});

// --- 2. scoreSkills Tests ---

test('scoreSkills handles full, partial, zero, preferred-only, and empty skill sets', () => {
    const profileSkills = {
        technical: ['JavaScript', 'Node.js', 'React'],
        tools: ['Git', 'MongoDB'],
        languages: ['English']
    };

    const full = scoreSkills(profileSkills, { required: ['JavaScript', 'Node.js'], preferred: [] });
    assert.equal(full.score, 100);
    assert.deepEqual(full.missing.required, []);

    const partial = scoreSkills(profileSkills, {
        required: ['JavaScript', 'Node.js', 'Kubernetes', 'AWS'],
        preferred: []
    });
    assert.equal(partial.score, 50);
    assert.deepEqual(partial.missing.required, ['kubernetes', 'aws']);

    const zero = scoreSkills(profileSkills, { required: ['Rust', 'Go'], preferred: [] });
    assert.equal(zero.score, 0);
    assert.deepEqual(zero.missing.required, ['rust', 'go']);

    const preferredOnly = scoreSkills(profileSkills, { required: [], preferred: ['React', 'Docker'] });
    assert.equal(preferredOnly.score, 50);
    assert.ok(preferredOnly.notes.length > 0);

    const bothEmpty = scoreSkills(profileSkills, { required: [], preferred: [] });
    assert.equal(bothEmpty.score, 50);
    assert.ok(bothEmpty.notes.length > 0);
});

// --- 3. scoreExperience Tests ---

test('scoreExperience scores exact, adjacent, distant, missing, and unspecified levels', () => {
    const midProfile = { experience: [{ role: 'Mid Software Engineer' }] };
    const emptyProfile = { experience: [] };

    assert.equal(scoreExperience(midProfile, { experienceLevel: 'mid' }), 100);
    assert.equal(scoreExperience(midProfile, { experienceLevel: 'senior' }), 60);
    assert.equal(scoreExperience(midProfile, { experienceLevel: 'intern' }), 30);
    assert.equal(scoreExperience(emptyProfile, { experienceLevel: 'mid' }), 50);
    assert.equal(scoreExperience(midProfile, { experienceLevel: 'unspecified' }), 50);
});

// --- 4. scoreLocation Tests ---

test('scoreLocation scores remote, city, country, mismatch, and missing locations', () => {
    const profile = { personalInfo: { location: 'Bengaluru, India' } };

    assert.ok(scoreLocation(profile, { location: { remote: true } }) >= 70);
    assert.equal(scoreLocation(profile, { location: { city: 'Bengaluru', country: 'India', remote: false } }), 100);
    assert.equal(scoreLocation(profile, { location: { city: 'Mumbai', country: 'India', remote: false } }), 70);
    assert.equal(scoreLocation(profile, { location: { city: 'Berlin', country: 'Germany', remote: false } }), 30);
    assert.equal(scoreLocation({ personalInfo: { location: null } }, { location: { city: 'Berlin', remote: false } }), 50);
});

test('preferred location scores India-profile India-job higher than USA-job', () => {
    const profile = { personalInfo: { location: 'Pune, India' } };
    const preferences = {
        preferredLocation: { country: 'India', city: 'Pune', remoteOnly: false }
    };
    const indiaJob = { location: { city: 'Pune', country: 'India', remote: false } };
    const usaJob = { location: { city: 'Austin', country: 'USA', remote: false } };

    assert.ok(scoreLocation(profile, indiaJob, preferences) > scoreLocation(profile, usaJob, preferences));
});

// --- 5. scorePreferences & computeScore Tests ---

test('scorePreferences returns zero weight when undefined and computeScore redistributes weights', () => {
    assert.deepEqual(scorePreferences({}, {}, undefined), { score: 0, weight: 0 });

    const profile = {
        personalInfo: { location: 'Bengaluru, India' },
        skills: { technical: ['JavaScript', 'Node.js'], tools: [], languages: [] },
        experience: [{ role: 'Backend Intern' }]
    };
    const job = {
        skills: { required: ['javascript', 'node.js'], preferred: [] },
        experienceLevel: 'intern',
        location: { city: 'Bengaluru', country: 'India', remote: false }
    };

    const result = computeScore(profile, job, undefined);
    const weightSum =
        result.weights.skills +
        result.weights.experience +
        result.weights.location +
        result.weights.preferences;

    assert.equal(result.weights.preferences, 0);
    assert.ok(Math.abs(weightSum - 1) < 0.001);
    assert.equal(Number.isInteger(result.score), true);
    assert.equal(result.score, 100);
});

// --- 6. rankMatches & buildFallbackExplanation Tests ---

test('rankMatches sorts by score desc and breaks ties by jobId asc', () => {
    const ranked = rankMatches([
        { jobId: 'job_b', score: 80 },
        { jobId: 'job_a', score: 80 },
        { jobId: 'job_c', score: 95 }
    ]);
    assert.deepEqual(ranked.map((m) => m.jobId), ['job_c', 'job_a', 'job_b']);
});

test('buildFallbackExplanation is deterministic and references matching/missing counts', () => {
    const match = {
        matchingSkills: { required: ['javascript', 'node.js'], preferred: [] },
        missingSkills: { required: ['kubernetes'], preferred: [] }
    };
    const text1 = buildFallbackExplanation(match);
    const text2 = buildFallbackExplanation(match);
    assert.equal(text1, text2);
    assert.match(text1, /2 of 3 required skills/);
    assert.match(text1, /kubernetes/);
});

// --- 7. generateExplanation & Concurrency Cap Tests ---

test('generateExplanation uses Gemini for grounded output, falls back on fabricated skill or error, and omits description.raw', async () => {
    const baseMatch = buildValidMatch();
    const job = {
        role: { title: 'Backend Engineer' },
        company: { name: 'Acme' },
        description: { raw: 'SECRET_UNTRUSTED_DESCRIPTION_TEXT_DO_NOT_SEND' }
    };

    let capturedPrompt = '';
    const validAi = {
        interactions: {
            async create(params) {
                capturedPrompt = params.input;
                return {
                    output_text: JSON.stringify({
                        explanation: 'You match on javascript and node.js; docker is missing.'
                    })
                };
            }
        }
    };

    const okRes = await generateExplanation(baseMatch, {}, job, validAi);
    assert.equal(okRes.explanationSource, 'gemini');
    assert.ok(!capturedPrompt.includes('SECRET_UNTRUSTED_DESCRIPTION_TEXT_DO_NOT_SEND'));

    const hallucinatingAi = {
        interactions: {
            async create() {
                return {
                    output_text: JSON.stringify({
                        explanation: 'Great match for rust and kubernetes.'
                    })
                };
            }
        }
    };
    const fallbackOnHallucination = await generateExplanation(baseMatch, {}, job, hallucinatingAi);
    assert.equal(fallbackOnHallucination.explanationSource, 'fallback');

    const failingAi = {
        interactions: {
            async create() {
                throw new Error('Gemini unavailable');
            }
        }
    };
    const fallbackOnError = await generateExplanation(baseMatch, {}, job, failingAi);
    assert.equal(fallbackOnError.explanationSource, 'fallback');
});

test('matchJobs enforces concurrency cap of 3 simultaneous Gemini calls', async () => {
    let active = 0;
    let maxActive = 0;

    const slowAi = {
        interactions: {
            async create() {
                active += 1;
                maxActive = Math.max(maxActive, active);
                await new Promise((r) => setTimeout(r, 20));
                active -= 1;
                return { output_text: JSON.stringify({ explanation: 'Matches on javascript.' }) };
            }
        }
    };

    const profile = {
        user: 'user_1',
        personalInfo: { location: 'Bengaluru, India' },
        skills: { technical: ['javascript'], tools: [], languages: [] },
        experience: []
    };
    const jobs = Array.from({ length: 7 }, (_, idx) => ({
        _id: `job_${idx}`,
        role: { title: 'Dev' },
        company: { name: 'Co' },
        location: { remote: true },
        skills: { required: ['javascript'], preferred: [], extractionSource: 'deterministic' }
    }));

    const results = await matchJobs(profile, jobs, undefined, slowAi);
    assert.equal(results.length, 7);
    assert.ok(maxActive <= 3, `Expected max concurrency <= 3, got ${maxActive}`);
    assert.ok(maxActive >= 2, `Expected concurrent execution, got maxActive=${maxActive}`);
});

// --- 8. Persistence & Service Orchestration Tests ---

test('upsertMatches is idempotent on { userId, jobId }, preserves createdAt and refreshes updatedAt', async () => {
    const store = new Map();
    const mockModel = {
        async findOne({ userId, jobId }) {
            return store.get(`${userId}:${jobId}`) || null;
        },
        async create(doc) {
            const record = {
                ...doc,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
                async save() {
                    this.updatedAt = '2026-12-19T12:00:00Z';
                    store.set(`${this.userId}:${this.jobId}`, this);
                    return this;
                }
            };
            store.set(`${doc.userId}:${doc.jobId}`, record);
            return record;
        }
    };

    await upsertMatches('user_1', [buildValidMatch({ score: 70 })], { jobMatchModel: mockModel });
    await upsertMatches('user_1', [buildValidMatch({ score: 88 })], { jobMatchModel: mockModel });

    const saved = store.get('user_1:job_1');
    assert.equal(saved.score, 88);
    assert.equal(saved.createdAt, '2026-12-01T00:00:00Z');
    assert.equal(saved.updatedAt, '2026-12-19T12:00:00Z');
});

test('runMatchingForUser throws clear error when profile missing and filters by minScore on happy path', async () => {
    await assert.rejects(
        () => runMatchingForUser('user_missing', {}, {
            candidateProfileModel: { async findOne() { return null; } }
        }),
        (err) => err instanceof JobMatchingError && err.statusCode === 404 && /Resume Intelligence/i.test(err.message)
    );

    const mockProfile = {
        user: 'user_1',
        personalInfo: { location: 'Bengaluru, India' },
        skills: { technical: ['javascript', 'node.js'], tools: [], languages: [] },
        experience: [{ role: 'Backend Intern' }]
    };
    const mockJobs = [
        {
            _id: 'job_high',
            role: { title: 'Backend Intern' },
            company: { name: 'Alpha' },
            location: { remote: true },
            experienceLevel: 'intern',
            skills: { required: ['javascript', 'node.js'], preferred: [], extractionSource: 'deterministic' }
        },
        {
            _id: 'job_low',
            role: { title: 'Senior Rust' },
            company: { name: 'Beta' },
            location: { city: 'Berlin', country: 'Germany', remote: false },
            experienceLevel: 'senior',
            skills: { required: ['rust', 'go'], preferred: [], extractionSource: 'deterministic' }
        }
    ];

    let persistedMatches = [];
    const result = await runMatchingForUser(
        'user_1',
        { minScore: 60 },
        {
            candidateProfileModel: { async findOne() { return mockProfile; } },
            listJobsFn: async () => ({ jobs: mockJobs }),
            upsertMatchesFn: async (_uid, matches) => { persistedMatches = matches; return matches; },
            aiClient: {
                interactions: {
                    async create() {
                        return { output_text: JSON.stringify({ explanation: 'Matches on javascript and node.js.' }) };
                    }
                }
            }
        }
    );

    assert.equal(result.summary.total, 2);
    assert.equal(result.summary.matched, 1);
    assert.equal(result.matches[0].jobId, 'job_high');
    assert.equal(persistedMatches.length, 1);
});

// --- 9. API Route Tests ---

function createTestServer({ currentUserId = 'user_1', isAuthenticated = true, controllerDeps = {} } = {}) {
    const app = express();
    app.use(express.json());

    const auth = (req, res, next) => {
        if (!isAuthenticated) {
            return res.status(401).json({ message: 'Unauthorized: No token provided' });
        }
        req.user = { id: currentUserId };
        next();
    };

    const controller = createJobMatchingController(controllerDeps);
    app.post('/api/agents/matching/run', auth, controller.runMatching);
    app.get('/api/agents/matching/:id', auth, controller.getMatch);

    return new Promise((resolve) => {
        const server = app.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

test('API rejects unauthenticated POST /run with 401 and returns 200 on authenticated POST /run', async (t) => {
    const unauth = await createTestServer({ isAuthenticated: false });
    t.after(() => unauth.server.close());
    const res401 = await fetch(`${unauth.baseUrl}/api/agents/matching/run`, { method: 'POST' });
    assert.equal(res401.status, 401);

    const authed = await createTestServer({
        controllerDeps: {
            runMatchingForUserFn: async () => ({
                matches: [buildValidMatch()],
                summary: { total: 1, matched: 1, avgScore: 82, topScore: 82 }
            })
        }
    });
    t.after(() => authed.server.close());

    const res200 = await fetch(`${authed.baseUrl}/api/agents/matching/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minScore: 50 })
    });
    const body = await res200.json();
    assert.equal(res200.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.matches.length, 1);
    assert.equal(body.summary.topScore, 82);
});

test('API GET /:id returns 404 when match belongs to another user (ownership enforced)', async (t) => {
    const serverCtx = await createTestServer({
        currentUserId: 'user_2',
        controllerDeps: {
            getMatchByIdFn: async (matchId, userId) => (
                matchId === 'match_1' && userId === 'user_1' ? buildValidMatch() : null
            )
        }
    });
    t.after(() => serverCtx.server.close());

    const res = await fetch(`${serverCtx.baseUrl}/api/agents/matching/match_1`);
    assert.equal(res.status, 404);
});
