const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const test = require('node:test');
const express = require('express');

const { TailoredResumeSchema } = require('../src/agents/schemas/tailoredResume.schema');
const {
    ResumeOptimizationError,
    buildOptimizationPrompt,
    checkFactualConsistency,
    optimizeResume,
    buildResumeHtml,
    renderTailoredResumePdf,
    generateTailoredResume
} = require('../src/agents/resumeOptimization.agent');
const aiService = require('../src/services/ai.service');
const { upsertTailoredResume } = require('../src/services/resumeOptimization.service');
const { createResumeOptimizationController } = require('../src/controllers/resumeOptimization.controller');

function buildSampleProfile() {
    return {
        user: 'user_1',
        personalInfo: {
            fullName: 'Aarav Sharma',
            email: 'aarav@example.com',
            phone: '+91-9876543210',
            location: 'Bengaluru, India',
            linkedin: 'https://linkedin.com/in/aarav',
            github: 'https://github.com/aarav',
            portfolio: null
        },
        summary: 'Backend developer focused on Node.js and MongoDB.',
        skills: {
            technical: ['JavaScript', 'Node.js', 'Express'],
            soft: ['Communication'],
            tools: ['Git', 'MongoDB'],
            languages: ['English']
        },
        experience: [
            {
                company: 'Acme Tech',
                role: 'Backend Intern',
                startDate: '2025-05',
                endDate: '2025-08',
                description: ['Built REST endpoints in Express'],
                technologies: ['Node.js', 'MongoDB']
            }
        ],
        education: [
            {
                institution: 'NIT Karnataka',
                degree: 'B.Tech',
                fieldOfStudy: 'Computer Science',
                startYear: 2022,
                graduationYear: 2026,
                grade: '8.7 CGPA'
            }
        ],
        projects: [
            {
                name: 'ApplyMate',
                description: 'Job tracking backend',
                technologies: ['Node.js', 'Express'],
                url: 'https://github.com/aarav/applymate'
            }
        ],
        certifications: ['AWS Cloud Practitioner']
    };
}

function buildSampleJob() {
    return {
        _id: 'job_1',
        role: { title: 'Backend Engineer' },
        company: { name: 'Beta Corp' },
        skills: {
            required: ['node.js', 'express'],
            preferred: ['mongodb'],
            extractionSource: 'deterministic'
        },
        experienceLevel: 'entry',
        description: { raw: 'SECRET_RAW_JOB_DESCRIPTION_DO_NOT_INCLUDE' }
    };
}

function buildSampleMatch() {
    return {
        _id: 'match_1',
        score: 88,
        scoreBreakdown: {
            skills: 100,
            experience: 60,
            location: 70,
            preferences: 0,
            weights: { skills: 0.6667, experience: 0.2222, location: 0.1111, preferences: 0 }
        },
        matchingSkills: { required: ['node.js', 'express'], preferred: ['mongodb'] },
        missingSkills: { required: [], preferred: [] },
        jobSkillsSource: 'deterministic'
    };
}

function buildValidDraft() {
    return {
        summary: 'Backend developer skilled in Node.js, Express, and MongoDB.',
        skills: {
            technical: ['Node.js', 'Express', 'JavaScript'],
            soft: ['Communication'],
            tools: ['MongoDB', 'Git'],
            languages: ['English']
        },
        experience: [
            {
                company: 'Acme Tech',
                role: 'Backend Intern',
                startDate: '2025-05',
                endDate: '2025-08',
                description: ['Built REST endpoints in Express'],
                highlights: ['Delivered scalable REST endpoints using Node.js and Express']
            }
        ],
        education: [
            {
                institution: 'NIT Karnataka',
                degree: 'B.Tech',
                fieldOfStudy: 'Computer Science',
                startYear: 2022,
                graduationYear: 2026,
                grade: '8.7 CGPA'
            }
        ],
        projects: [
            {
                name: 'ApplyMate',
                description: 'Backend job tracking platform',
                technologies: ['Node.js', 'Express'],
                url: 'https://github.com/aarav/applymate'
            }
        ],
        certifications: ['AWS Cloud Practitioner']
    };
}

// --- 1. Schema Tests ---

test('TailoredResumeSchema validates a full tailored resume and rejects missing userId/jobId', () => {
    const valid = TailoredResumeSchema.parse({
        userId: 'user_1',
        jobId: 'job_1',
        matchId: 'match_1',
        targetRole: { title: 'Backend Engineer', company: 'Beta Corp' },
        contact: { fullName: 'Aarav Sharma', email: 'aarav@example.com', links: [] },
        ...buildValidDraft(),
        removedContent: [],
        metadata: {
            generatedAt: '2026-12-19T12:00:00Z',
            optimizationVersion: '1.0.0',
            sourceMatchScore: 88,
            jobSkillsSource: 'deterministic'
        },
        pdf: { storage: 'local', path: 'uploads/tailored-resumes/u_j.pdf', bytes: 1024 }
    });
    assert.equal(valid.userId, 'user_1');
    assert.equal(valid.metadata.jobSkillsSource, 'deterministic');

    assert.throws(() => TailoredResumeSchema.parse({ jobId: 'job_1', targetRole: { title: 'Dev', company: 'Co' }, contact: {}, skills: { technical: [], soft: [], tools: [], languages: [] }, metadata: { generatedAt: 'x', optimizationVersion: '1' } }));
});

// --- 2. buildOptimizationPrompt Tests ---

test('buildOptimizationPrompt includes structured skills and excludes description.raw and raw resume text', () => {
    const profile = { ...buildSampleProfile(), rawResumeText: 'RAW_RESUME_SECRET_TEXT' };
    const job = buildSampleJob();
    const match = buildSampleMatch();

    const prompt = buildOptimizationPrompt(profile, job, match);
    assert.ok(prompt.includes('Node.js'));
    assert.ok(prompt.includes('express'));
    assert.ok(!prompt.includes('SECRET_RAW_JOB_DESCRIPTION_DO_NOT_INCLUDE'));
    assert.ok(!prompt.includes('RAW_RESUME_SECRET_TEXT'));
});

// --- 3. optimizeResume Tests (Mocked Gemini) ---

test('optimizeResume handles happy path, strips fabricated content, overwrites contact, and throws on error', async () => {
    const profile = buildSampleProfile();
    const job = buildSampleJob();
    const match = buildSampleMatch();

    // Happy path
    const happyAi = {
        interactions: {
            async create() {
                return { output_text: JSON.stringify(buildValidDraft()) };
            }
        }
    };
    const res = await optimizeResume(profile, job, match, happyAi);
    assert.equal(res.contact.email, 'aarav@example.com');
    assert.equal(res.metadata.jobSkillsSource, 'deterministic');
    assert.deepEqual(res.removedContent, []);

    // Fabricated skill, experience, and changed contact email
    const fabricatedDraft = buildValidDraft();
    fabricatedDraft.contact = { email: 'hacker@evil.com', fullName: 'Fake Name' };
    fabricatedDraft.skills.technical.push('Kubernetes');
    fabricatedDraft.experience.push({
        company: 'Google',
        role: 'Staff Engineer',
        startDate: '2020-01',
        endDate: '2024-01',
        description: [],
        highlights: ['Led 100 engineers']
    });

    const fabAi = {
        interactions: {
            async create() {
                return { output_text: JSON.stringify(fabricatedDraft) };
            }
        }
    };
    const sanitizedRes = await optimizeResume(profile, job, match, fabAi);
    assert.equal(sanitizedRes.contact.email, 'aarav@example.com');
    assert.equal(sanitizedRes.contact.fullName, 'Aarav Sharma');
    assert.ok(!sanitizedRes.skills.technical.includes('Kubernetes'));
    assert.equal(sanitizedRes.experience.length, 1);
    assert.ok(sanitizedRes.removedContent.some((r) => r.includes('Kubernetes')));
    assert.ok(sanitizedRes.removedContent.some((r) => r.includes('Google')));
    assert.ok(sanitizedRes.removedContent.some((r) => r.includes('hacker@evil.com')));

    // Invalid JSON -> ResumeOptimizationError
    await assert.rejects(
        () => optimizeResume(profile, job, match, {
            interactions: { async create() { return { output_text: '{bad json' }; } }
        }),
        (err) => err instanceof ResumeOptimizationError && err.code === 'MALFORMED_MODEL_JSON'
    );

    // Gemini throws -> ResumeOptimizationError
    await assert.rejects(
        () => optimizeResume(profile, job, match, {
            interactions: { async create() { throw new Error('Gemini down'); } }
        }),
        (err) => err instanceof ResumeOptimizationError && err.code === 'AI_SERVICE_ERROR'
    );
});

// --- 4. checkFactualConsistency Pure Tests ---

test('checkFactualConsistency enforces all six fabrication checks and contact overwrite', () => {
    const profile = buildSampleProfile();
    const draft = {
        contact: { email: 'wrong@example.com', fullName: 'Wrong' },
        targetRole: { title: 'Wrong', company: 'Wrong' },
        skills: {
            technical: ['Node.js', 'Rust'],
            soft: ['Communication'],
            tools: ['MongoDB', 'Terraform'],
            languages: ['English']
        },
        experience: [
            {
                company: 'Acme Tech',
                role: 'Backend Intern',
                startDate: '2025-05',
                endDate: '2025-08',
                description: ['Built APIs'],
                highlights: ['', 'Rephrased valid highlight']
            },
            {
                company: 'FakeCorp',
                role: 'CTO',
                startDate: '2024-01',
                endDate: '2025-01',
                description: [],
                highlights: []
            }
        ],
        education: [
            ...profile.education,
            { institution: 'MIT', degree: 'PhD', fieldOfStudy: 'AI', startYear: 2020, graduationYear: 2024 }
        ],
        projects: [
            { name: 'ApplyMate', description: 'Tailored desc', technologies: ['Node.js', 'GraphQL'] },
            { name: 'FakeProject', description: 'Fake', technologies: ['Python'] }
        ],
        certifications: ['AWS Cloud Practitioner', 'Fake Cert']
    };

    const { sanitized, removed } = checkFactualConsistency(draft, profile, buildSampleJob());
    assert.equal(sanitized.contact.email, 'aarav@example.com');
    assert.equal(sanitized.targetRole.company, 'Beta Corp');
    assert.deepEqual(sanitized.skills.technical, ['Node.js']);
    assert.deepEqual(sanitized.skills.tools, ['MongoDB']);
    assert.equal(sanitized.experience.length, 1);
    assert.deepEqual(sanitized.experience[0].highlights, ['Rephrased valid highlight']);
    assert.equal(sanitized.education.length, 1);
    assert.equal(sanitized.projects.length, 1);
    assert.deepEqual(sanitized.projects[0].technologies, ['Node.js']);
    assert.deepEqual(sanitized.certifications, ['AWS Cloud Practitioner']);
    assert.ok(removed.length >= 6);
});

// --- 5. renderTailoredResumePdf & Orchestration Tests ---

test('renderTailoredResumePdf renders deterministic escaped HTML via Puppeteer without calling Gemini', async () => {
    const originalCreate = aiService.ai.interactions.create;
    let geminiCalls = 0;
    aiService.ai.interactions.create = async () => {
        geminiCalls += 1;
        throw new Error('Gemini must not be called during PDF rendering');
    };

    let capturedHtml = '';
    const mockPuppeteer = {
        async launch() {
            return {
                async newPage() {
                    return {
                        async setContent(html) { capturedHtml = html; },
                        async pdf() { return Buffer.from('%PDF-1.4 deterministic'); }
                    };
                },
                async close() {}
            };
        }
    };

    const tailored = {
        targetRole: { title: 'Backend Engineer', company: 'Beta Corp' },
        contact: { fullName: 'Aarav Sharma', email: 'aarav@example.com', links: [] },
        summary: 'Backend summary <script>alert(1)</script>',
        skills: { technical: ['Node.js'], soft: [], tools: [], languages: [] },
        experience: [
            {
                company: 'Acme Tech',
                role: 'Backend Intern',
                startDate: '2025-05',
                endDate: '2025-08',
                description: [],
                highlights: ['Built APIs']
            }
        ],
        education: [],
        projects: [],
        certifications: []
    };

    try {
        const { buffer, bytes } = await renderTailoredResumePdf(tailored, { puppeteerLib: mockPuppeteer });
        assert.equal(geminiCalls, 0);
        assert.ok(Buffer.isBuffer(buffer));
        assert.equal(bytes, buffer.length);
        assert.equal(capturedHtml, buildResumeHtml(tailored));
        assert.match(capturedHtml, /Aarav Sharma/);
        assert.match(capturedHtml, /Node\.js/);
        assert.match(capturedHtml, /Acme Tech/);
        assert.match(capturedHtml, /Backend Intern/);
        assert.match(capturedHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
        assert.doesNotMatch(capturedHtml, /<script>/);
    } finally {
        aiService.ai.interactions.create = originalCreate;
    }
});

test('renderTailoredResumePdf produces identical HTML on repeated calls for the same TailoredResume', async () => {
    const captured = [];
    const mockPuppeteer = {
        async launch() {
            return {
                async newPage() {
                    return {
                        async setContent(html) { captured.push(html); },
                        async pdf() { return Buffer.from('%PDF-1.4'); }
                    };
                },
                async close() {}
            };
        }
    };

    const tailored = {
        targetRole: { title: 'Backend Engineer', company: 'Beta Corp' },
        contact: { fullName: 'Aarav Sharma', email: 'aarav@example.com', links: [] },
        summary: 'Deterministic summary',
        skills: { technical: ['Node.js', 'Express'], soft: [], tools: [], languages: [] },
        experience: [],
        education: [],
        projects: [],
        certifications: []
    };

    await renderTailoredResumePdf(tailored, { puppeteerLib: mockPuppeteer });
    await renderTailoredResumePdf(tailored, { puppeteerLib: mockPuppeteer });

    assert.equal(captured.length, 2);
    assert.equal(captured[0], buildResumeHtml(tailored));
    assert.equal(captured[0], captured[1]);
});

test('generateTailoredResume validates missing profile, missing job, missing match, and happy path', async () => {
    const profile = buildSampleProfile();
    const job = buildSampleJob();
    const match = buildSampleMatch();

    await assert.rejects(
        () => generateTailoredResume('u1', 'j1', { useMatch: true }, {
            candidateProfileModel: { async findOne() { return null; } }
        }),
        (err) => err instanceof ResumeOptimizationError && err.code === 'PROFILE_NOT_FOUND'
    );

    await assert.rejects(
        () => generateTailoredResume('u1', 'j1', { useMatch: true }, {
            candidateProfileModel: { async findOne() { return profile; } },
            jobListingModel: { async findById() { return null; } }
        }),
        (err) => err instanceof ResumeOptimizationError && err.code === 'JOB_NOT_FOUND'
    );

    await assert.rejects(
        () => generateTailoredResume('u1', 'j1', { useMatch: true }, {
            candidateProfileModel: { async findOne() { return profile; } },
            jobListingModel: { async findById() { return job; } },
            jobMatchModel: { async findOne() { return null; } }
        }),
        (err) => err instanceof ResumeOptimizationError && err.code === 'MATCH_NOT_FOUND'
    );

    const happy = await generateTailoredResume('u1', 'j1', { useMatch: true }, {
        candidateProfileModel: { async findOne() { return profile; } },
        jobListingModel: { async findById() { return job; } },
        jobMatchModel: { async findOne() { return match; } },
        aiClient: { interactions: { async create() { return { output_text: JSON.stringify(buildValidDraft()) }; } } },
        pdfRendererFn: async () => Buffer.from('%PDF-1.4 ok')
    });

    assert.equal(happy.tailoredResume.metadata.jobSkillsSource, 'deterministic');
    assert.ok(Buffer.isBuffer(happy.pdfBuffer));
});

// --- 6. Persistence Tests ---

test('upsertTailoredResume upserts by { userId, jobId }, deletes old artifact, and writes new artifact once', async () => {
    const store = new Map();
    const deletedKeys = [];
    let writeCount = 0;

    const mockModel = {
        async findOne({ userId, jobId }) {
            return store.get(`${userId}:${jobId}`) || null;
        },
        async create(doc) {
            const rec = {
                ...doc,
                createdAt: '2026-12-01T00:00:00Z',
                async save() {
                    store.set(`${this.userId}:${this.jobId}`, this);
                    return this;
                }
            };
            store.set(`${doc.userId}:${doc.jobId}`, rec);
            return rec;
        }
    };

    const saveArtifactFn = async (buf, key) => {
        writeCount += 1;
        return { storage: 'local', path: `uploads/tailored-resumes/${key}`, key, bytes: buf.length };
    };
    const deleteArtifactFn = async (key) => { deletedKeys.push(key); };

    const first = await upsertTailoredResume(
        'user_1',
        'job_1',
        { targetRole: { title: 'Dev', company: 'Co' }, contact: {}, skills: {}, metadata: { generatedAt: 'x', optimizationVersion: '1.0.0' } },
        Buffer.from('%PDF-1'),
        { tailoredResumeModel: mockModel, saveArtifactFn, deleteArtifactFn }
    );
    assert.equal(writeCount, 1);
    const firstKey = first.pdf.key;

    const second = await upsertTailoredResume(
        'user_1',
        'job_1',
        { targetRole: { title: 'Dev', company: 'Co' }, contact: {}, skills: {}, metadata: { generatedAt: 'y', optimizationVersion: '1.0.0' } },
        Buffer.from('%PDF-2'),
        { tailoredResumeModel: mockModel, saveArtifactFn, deleteArtifactFn }
    );

    assert.equal(writeCount, 2);
    assert.deepEqual(deletedKeys, [firstKey]);
    assert.equal(second.createdAt, '2026-12-01T00:00:00Z');
});

// --- 7. API Route Tests ---

function createTestServer({ currentUserId = 'user_1', isAuthenticated = true, controllerDeps = {} } = {}) {
    const app = express();
    app.use(express.json());
    const auth = (req, res, next) => {
        if (!isAuthenticated) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        req.user = { id: currentUserId };
        next();
    };
    const controller = createResumeOptimizationController(controllerDeps);
    app.post('/api/agents/resume-optimization/generate', auth, controller.generateTailoredResume);
    app.get('/api/agents/resume-optimization/:jobId/pdf', auth, controller.downloadTailoredResumePdf);
    app.get('/api/agents/resume-optimization/:jobId', auth, controller.getTailoredResume);
    app.delete('/api/agents/resume-optimization/:jobId', auth, controller.deleteTailoredResume);

    return new Promise((resolve) => {
        const server = app.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

test('API enforces auth, ownership, and returns PDF content type on download', async (t) => {
    const unauth = await createTestServer({ isAuthenticated: false });
    t.after(() => unauth.server.close());
    assert.equal((await fetch(`${unauth.baseUrl}/api/agents/resume-optimization/generate`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${unauth.baseUrl}/api/agents/resume-optimization/job_1`)).status, 401);
    assert.equal((await fetch(`${unauth.baseUrl}/api/agents/resume-optimization/job_1`, { method: 'DELETE' })).status, 401);

    const authed = await createTestServer({
        currentUserId: 'user_2',
        controllerDeps: {
            generateAndSaveFn: async () => ({ _id: 'tr_1', jobId: 'job_1', targetRole: { title: 'Dev', company: 'Co' } }),
            getTailoredResumeFn: async (uid, jid) => (uid === 'user_1' && jid === 'job_1' ? { _id: 'tr_1' } : null),
            getPdfStreamFn: async () => ({ stream: Readable.from([Buffer.from('%PDF-1.4')]), fileName: 'tailored-resume-job_1.pdf' })
        }
    });
    t.after(() => authed.server.close());

    const postRes = await fetch(`${authed.baseUrl}/api/agents/resume-optimization/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: 'job_1' })
    });
    assert.equal(postRes.status, 200);
    assert.equal((await postRes.json()).success, true);

    const ownershipRes = await fetch(`${authed.baseUrl}/api/agents/resume-optimization/job_1`);
    assert.equal(ownershipRes.status, 404);

    const pdfRes = await fetch(`${authed.baseUrl}/api/agents/resume-optimization/job_1/pdf`);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
});

test('GET /api/agents/resume-optimization lists tailored resumes for authenticated user only', async (t) => {
    const app = express();
    app.use(express.json());
    let authUser = null;
    const auth = (req, res, next) => {
        if (!authUser) return res.status(401).json({ message: 'Unauthorized' });
        req.user = { id: authUser };
        next();
    };

    let capturedUserId = null;
    const controller = createResumeOptimizationController({
        listTailoredResumesFn: async (uid, { page, limit }) => {
            capturedUserId = uid;
            return {
                items: [{
                    _id: 'tr_1',
                    jobId: 'job_1',
                    targetRole: { title: 'Backend Engineer', company: 'Beta Corp' },
                    metadata: { generatedAt: '2026-12-19T12:00:00Z', optimizationVersion: '1.0.0' },
                    pdf: { storage: 'local', path: 'uploads/tailored-resumes/r.pdf', bytes: 1024, buffer: Buffer.from('x') },
                    createdAt: '2026-12-19T12:00:00Z',
                    updatedAt: '2026-12-19T12:00:00Z'
                }],
                pagination: { page, limit, total: 1, totalPages: 1 }
            };
        }
    });
    app.get('/api/agents/resume-optimization', auth, controller.listTailoredResumes);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    assert.equal((await fetch(`${baseUrl}/api/agents/resume-optimization`)).status, 401);

    authUser = 'user_1';
    const res = await fetch(`${baseUrl}/api/agents/resume-optimization?page=1&limit=10`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(capturedUserId, 'user_1');
    assert.equal(body.resumes.length, 1);
    assert.equal(body.resumes[0].pdf.buffer, undefined);
    assert.equal(body.pagination.total, 1);
});

// --- 8. Phase 13 Tests: Achievements, One-Page Loop, HTML Sections, Filenames ---

test('checkFactualConsistency retains grounded achievements and removes ungrounded ones', () => {
    const profile = {
        personalInfo: { fullName: 'Olivia Smith', email: 'olivia@example.com' },
        summary: 'Backend engineer who won the Best Hack Award in 2025.',
        skills: { technical: ['Node.js'], soft: [], tools: [], languages: [] },
        experience: [{
            company: 'Acme',
            role: 'Engineer',
            startDate: '2024',
            endDate: null,
            description: ['Built APIs'],
            highlights: ['Reduced API latency by 40%']
        }],
        education: [],
        projects: [],
        certifications: ['AWS Certified Developer']
    };

    const draft = {
        skills: { technical: ['Node.js'], soft: [], tools: [], languages: [] },
        experience: [{ company: 'Acme', role: 'Engineer', startDate: '2024', endDate: null, description: ['Built APIs'], highlights: [] }],
        education: [],
        projects: [],
        certifications: [],
        achievements: [
            'Won the Best Hack Award in 2025',
            'Reduced API latency by 40%',
            'Invented Quantum Database Engine'
        ]
    };

    const { sanitized, removed } = checkFactualConsistency(draft, profile);
    assert.deepEqual(sanitized.achievements, [
        'Won the Best Hack Award in 2025',
        'Reduced API latency by 40%'
    ]);
    assert.ok(removed.some((r) => r.includes('Unverified achievement removed: Invented Quantum Database Engine')));
});

test('buildOptimizationPrompt includes one-page, ATS, achievements, action verb, and bullet guidance', () => {
    const prompt = buildOptimizationPrompt(
        { summary: 'Dev', skills: { technical: ['Node.js'] }, experience: [] },
        { role: { title: 'Backend Dev' }, company: { name: 'Acme' }, skills: { required: ['Node.js'], preferred: [] } }
    );
    assert.match(prompt, /ONE PAGE/i);
    assert.match(prompt, /ATS-friendly/i);
    assert.match(prompt, /achievements/i);
    assert.match(prompt, /action verb/i);
    assert.match(prompt, /2-5 bullet/i);
});

test('buildResumeHtml renders all sections in order and omits empty sections', () => {
    const fullHtml = buildResumeHtml({
        contact: { fullName: 'Olivia Smith', email: 'o@example.com', phone: '999', location: 'Bengaluru', links: ['github.com/o'] },
        summary: 'Experienced backend developer.',
        skills: { technical: ['Node.js'], tools: ['Docker'], languages: ['English'], soft: ['Ownership'] },
        experience: [{ company: 'Acme', role: 'Dev', startDate: '2024', endDate: null, description: ['Built services'], highlights: ['Cut latency'] }],
        projects: [{ name: 'ProjA', description: 'API gateway', technologies: ['Node.js'], url: 'https://example.com' }],
        education: [{ institution: 'IIT', degree: 'B.Tech', fieldOfStudy: 'CS', startYear: 2020, graduationYear: 2024 }],
        certifications: ['AWS SAA'],
        achievements: ['Best Hack Award']
    });
    for (const heading of ['Summary', 'Skills', 'Experience', 'Projects', 'Education', 'Certifications', 'Achievements']) {
        assert.ok(fullHtml.includes(`<h2>${heading}</h2>`), `Missing section ${heading}`);
    }

    const sparseHtml = buildResumeHtml({
        contact: { fullName: 'Olivia Smith' },
        summary: 'Experienced backend developer.',
        skills: { technical: ['Node.js'], tools: [], languages: [], soft: [] },
        experience: [],
        projects: [],
        education: [],
        certifications: [],
        achievements: []
    });
    assert.ok(sparseHtml.includes('<h2>Summary</h2>'));
    assert.ok(sparseHtml.includes('<h2>Skills</h2>'));
    assert.ok(!sparseHtml.includes('<h2>Projects</h2>'));
    assert.ok(!sparseHtml.includes('<h2>Certifications</h2>'));
    assert.ok(!sparseHtml.includes('<h2>Achievements</h2>'));
});

test('renderTailoredResumePdf reduces highlights on multi-page output, stays bounded at 5 attempts, and makes no LLM calls', async () => {
    const sampleDoc = {
        contact: { fullName: 'Olivia Smith' },
        summary: 'Backend engineer.',
        skills: { technical: ['Node.js'], tools: [], languages: [], soft: [] },
        experience: [
            {
                company: 'OldCo',
                role: 'Intern',
                startDate: '2021-01',
                endDate: '2021-06',
                description: [],
                highlights: ['H1', 'H2', 'H3', 'H4', 'H5']
            },
            {
                company: 'NewCo',
                role: 'Engineer',
                startDate: '2024-01',
                endDate: null,
                description: [],
                highlights: ['N1', 'N2', 'N3', 'N4']
            }
        ],
        education: [{ institution: 'IIT', degree: 'B.Tech', fieldOfStudy: 'CS', startYear: 2018, graduationYear: 2022 }],
        projects: [],
        certifications: [],
        achievements: []
    };

    const calls = [];
    let pageCalls = 0;
    const result = await renderTailoredResumePdf(sampleDoc, {
        buildHtmlFn: (doc, opts) => {
            calls.push({ doc, opts });
            return buildResumeHtml(doc, opts);
        },
        htmlToPdfFn: async () => Buffer.from('%PDF-1.4 fake'),
        pageCountFn: async () => {
            pageCalls += 1;
            return pageCalls === 1 ? { numpages: 2 } : { numpages: 1 };
        }
    });

    assert.equal(calls.length, 2);
    assert.ok(Buffer.isBuffer(result.buffer));
    assert.equal(calls[0].doc.experience[0].highlights.length, 5);
    assert.equal(calls[1].doc.experience[0].highlights.length, 3);
    assert.equal(sampleDoc.experience[0].highlights.length, 5);
    assert.deepEqual(calls[1].doc.skills.technical, ['Node.js']);
    assert.equal(calls[1].doc.education.length, 1);

    const boundedCalls = [];
    await renderTailoredResumePdf(sampleDoc, {
        buildHtmlFn: (doc, opts) => {
            boundedCalls.push(doc);
            return buildResumeHtml(doc, opts);
        },
        htmlToPdfFn: async () => Buffer.from('%PDF-1.4 still-long'),
        pageCountFn: async () => ({ numpages: 2 })
    });
    assert.equal(boundedCalls.length, 5);
});

test('buildResumeFilename sanitizes segments, handles missing fields, and truncates to <= 120 chars', () => {
    const { buildResumeFilename } = require('../src/controllers/resumeOptimization.controller');

    assert.equal(
        buildResumeFilename(
            { contact: { fullName: 'Olivia Smith' }, targetRole: { company: 'Acme Corp', title: 'Backend Developer' } },
            'job1'
        ),
        'Olivia_Smith_Acme_Corp_Backend_Developer.pdf'
    );

    assert.equal(
        buildResumeFilename(
            { contact: { fullName: "O'Brien, John" }, targetRole: { company: 'A/B:C*?', title: 'SDE 1' } },
            'job2'
        ),
        'OBrien_John_ABC_SDE_1.pdf'
    );

    assert.equal(
        buildResumeFilename(
            { contact: { fullName: '' }, targetRole: { company: 'Acme', title: 'Dev' } },
            'job3'
        ),
        'tailored-resume-job3.pdf'
    );

    const longName = buildResumeFilename(
        {
            contact: { fullName: 'A'.repeat(60) },
            targetRole: { company: 'B'.repeat(60), title: 'C'.repeat(60) }
        },
        'job4'
    );
    assert.ok(longName.length <= 120);
    assert.ok(longName.endsWith('.pdf'));
});

test('downloadTailoredResumePdf sets Content-Disposition and X-Resume-Filename headers', async (t) => {
    const { server, baseUrl } = await createTestServer({
        controllerDeps: {
            getPdfStreamFn: async () => ({
                stream: Readable.from([Buffer.from('%PDF-1.4')]),
                fileName: 'tailored-resume-job_1.pdf',
                tailoredResume: {
                    contact: { fullName: 'Olivia Smith' },
                    targetRole: { company: 'Acme Corp', title: 'Backend Developer' }
                }
            })
        }
    });
    t.after(() => server.close());

    const res = await fetch(`${baseUrl}/api/agents/resume-optimization/job_1/pdf`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.equal(
        res.headers.get('content-disposition'),
        'attachment; filename="Olivia_Smith_Acme_Corp_Backend_Developer.pdf"'
    );
    assert.equal(
        res.headers.get('x-resume-filename'),
        'Olivia_Smith_Acme_Corp_Backend_Developer.pdf'
    );
});

test('buildOptimizationPrompt includes complete profile details (detailedDescription, projects, achievements, targetJobProfiles)', () => {
    const prompt = buildOptimizationPrompt(
        {
            personalInfo: { fullName: 'Olivia Smith' },
            summary: 'Backend engineer',
            professionalDetails: { yearsOfExperience: 3, currentJobTitle: 'SDE-2' },
            skills: { technical: ['Node.js'], frameworks: ['Express'], databases: ['MongoDB'] },
            experience: [{
                company: 'Acme',
                role: 'SDE-2',
                detailedDescription: 'Designed event-driven microservices handling 10k RPS.',
                responsibilities: ['Owned payment service'],
                achievements: ['Reduced p99 latency by 45%'],
                technologies: ['Node.js', 'Kafka'],
                quantifiableResults: ['99.99% uptime']
            }],
            projects: [{
                name: 'OrderFlow',
                overview: 'Distributed order processor',
                description: 'Built idempotent order pipeline in Node.js and MongoDB.',
                personalImplementation: 'Implemented outbox worker',
                technologies: ['Node.js', 'MongoDB'],
                results: 'Zero duplicate charges'
            }],
            achievements: [{ title: 'Top Performer 2025', description: 'Awarded for reliability', metrics: '99.99% SLA' }],
            targetJobProfiles: [{ targetTitle: 'Senior Backend Engineer', workMode: 'remote' }]
        },
        { role: { title: 'Backend Engineer' }, company: { name: 'Beta' }, skills: { required: ['Node.js', 'MongoDB'], preferred: [] } }
    );

    assert.ok(prompt.includes('Designed event-driven microservices handling 10k RPS.'));
    assert.ok(prompt.includes('Implemented outbox worker'));
    assert.ok(prompt.includes('Top Performer 2025'));
    assert.ok(prompt.includes('Senior Backend Engineer'));
});
