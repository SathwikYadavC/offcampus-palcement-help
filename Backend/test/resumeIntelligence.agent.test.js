const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const express = require('express');
const cookieParser = require('cookie-parser');

const {
    analyzeResume,
    ResumeIntelligenceError
} = require('../src/agents/resumeIntelligence.agent');
const { GEMINI_MODEL } = require('../src/services/ai.service');
const { upsertCandidateProfile } = require('../src/services/candidateProfile.service');
const {
    createResumeIntelligenceController
} = require('../src/controllers/resumeIntelligence.controller');
const upload = require('../src/middlewares/file.middleware');

function createSampleProfile(overrides = {}) {
    return {
        personalInfo: {
            fullName: 'Rohan Verma',
            email: 'rohan@example.com',
            phone: '+91-9999988888',
            location: 'Pune, India',
            linkedin: null,
            github: 'https://github.com/rohan',
            portfolio: null
        },
        summary: 'Backend developer experienced with Node.js and MongoDB.',
        skills: {
            technical: ['JavaScript', 'Node.js', 'Express'],
            soft: ['Teamwork'],
            tools: ['MongoDB', 'Git'],
            languages: ['English', 'Hindi']
        },
        experience: [
            {
                company: 'Beta Systems',
                role: 'Backend Intern',
                startDate: '2025-01',
                endDate: '2025-06',
                description: ['Built REST APIs'],
                technologies: ['Node.js', 'Express']
            }
        ],
        education: [
            {
                institution: 'Pune University',
                degree: 'B.E.',
                fieldOfStudy: 'Information Technology',
                startYear: 2021,
                graduationYear: 2025,
                grade: null
            }
        ],
        projects: [
            {
                name: 'Task API',
                description: 'Task management backend',
                technologies: ['Node.js', 'MongoDB'],
                url: null
            }
        ],
        certifications: [],
        missingFields: ['personalInfo.linkedin', 'personalInfo.portfolio'],
        confidence: 0.88,
        ...overrides
    };
}

function createMockAiClient(outputTextOrError) {
    return {
        interactions: {
            async create() {
                if (outputTextOrError instanceof Error) {
                    throw outputTextOrError;
                }
                return { output_text: outputTextOrError };
            }
        }
    };
}

// --- A. Agent Tests ---

test('agent extracts structured candidate profile using mocked Gemini client', async () => {
    const expected = createSampleProfile();
    const mockAi = createMockAiClient(JSON.stringify(expected));

    const result = await analyzeResume({
        resumeText: 'Rohan Verma. Worked with JavaScript, Node.js, Express, MongoDB.',
        selfDescription: 'Looking for backend roles.',
        aiClient: mockAi
    });

    assert.equal(result.personalInfo.fullName, 'Rohan Verma');
    assert.deepEqual(result.skills.technical, ['JavaScript', 'Node.js', 'Express']);
    assert.equal(result.confidence, 0.88);
});

test('agent rejects empty resume text', async () => {
    await assert.rejects(
        () => analyzeResume({ resumeText: '   ', aiClient: createMockAiClient('{}') }),
        (err) => err instanceof ResumeIntelligenceError && err.statusCode === 400 && err.code === 'EMPTY_RESUME_TEXT'
    );
});

test('agent handles malformed model JSON', async () => {
    const mockAi = createMockAiClient('{ invalid json ');
    await assert.rejects(
        () => analyzeResume({ resumeText: 'Valid resume text', aiClient: mockAi }),
        (err) => err instanceof ResumeIntelligenceError && err.statusCode === 502 && err.code === 'MALFORMED_MODEL_JSON'
    );
});

test('agent handles invalid model output failing Zod validation', async () => {
    const invalid = createSampleProfile({ confidence: 4.2 });
    const mockAi = createMockAiClient(JSON.stringify(invalid));

    await assert.rejects(
        () => analyzeResume({ resumeText: 'Valid resume text', aiClient: mockAi }),
        (err) => err instanceof ResumeIntelligenceError && err.statusCode === 502 && err.code === 'INVALID_MODEL_OUTPUT'
    );
});

test('agent supports student/fresher resume with missing experience and graduation year', async () => {
    const fresher = createSampleProfile({
        experience: [],
        education: [
            {
                institution: 'Delhi Technological University',
                degree: 'B.Tech',
                fieldOfStudy: 'CSE',
                startYear: 2023,
                graduationYear: null,
                grade: null
            }
        ],
        missingFields: ['education.graduationYear', 'experience'],
        confidence: 0.72
    });
    const mockAi = createMockAiClient(JSON.stringify(fresher));

    const result = await analyzeResume({
        resumeText: 'Final year B.Tech CSE student at DTU. Projects in React and Node.js.',
        aiClient: mockAi
    });

    assert.deepEqual(result.experience, []);
    assert.equal(result.education[0].graduationYear, null);
    assert.ok(result.missingFields.includes('education.graduationYear'));
});

// --- B. Persistence Tests ---

test('persistence creates a new candidate profile and syncs user skills', async () => {
    let createdPayload = null;
    const savedUser = { skills: ['HTML'], saved: false, async save() { this.saved = true; } };

    const mockProfileModel = {
        async findOne() { return null; },
        async create(doc) {
            createdPayload = doc;
            return { _id: 'prof_1', ...doc };
        }
    };
    const mockUserModel = {
        async findById() { return savedUser; }
    };

    const extracted = createSampleProfile();
    const { candidateProfile, conflicts, created } = await upsertCandidateProfile({
        userId: 'user_1',
        extractedProfile: extracted,
        candidateProfileModel: mockProfileModel,
        userModel: mockUserModel
    });

    assert.equal(created, true);
    assert.equal(conflicts.length, 0);
    assert.equal(candidateProfile._id, 'prof_1');
    assert.equal(createdPayload.user, 'user_1');
    assert.equal(savedUser.saved, true);
    assert.deepEqual(savedUser.skills, ['HTML', 'JavaScript', 'Node.js', 'Express', 'MongoDB', 'Git']);
});

test('persistence updates unverified fields and preserves manually verified fields with conflict tracking', async () => {
    const existingDoc = {
        _id: 'prof_1',
        user: 'user_1',
        personalInfo: {
            fullName: 'Verified Name',
            email: 'verified@example.com',
            phone: null,
            location: 'Mumbai',
            linkedin: null,
            github: null,
            portfolio: null
        },
        summary: 'Old summary',
        skills: { technical: ['Java'], soft: [], tools: [], languages: [] },
        experience: [],
        education: [],
        projects: [],
        certifications: [],
        missingFields: [],
        confidence: 0.5,
        verifiedFields: ['personalInfo.email', 'personalInfo.fullName'],
        conflicts: [],
        async save() { return this; }
    };

    const mockProfileModel = {
        async findOne() { return existingDoc; }
    };
    const mockUserModel = {
        async findById() { return { skills: [], async save() {} }; }
    };

    const extracted = createSampleProfile(); // has fullName: 'Rohan Verma', email: 'rohan@example.com'
    const { candidateProfile, conflicts, created } = await upsertCandidateProfile({
        userId: 'user_1',
        extractedProfile: extracted,
        candidateProfileModel: mockProfileModel,
        userModel: mockUserModel
    });

    assert.equal(created, false);
    assert.equal(candidateProfile.personalInfo.fullName, 'Verified Name');
    assert.equal(candidateProfile.personalInfo.email, 'verified@example.com');
    assert.equal(candidateProfile.personalInfo.location, 'Pune, India');
    assert.equal(conflicts.length, 2);
    assert.deepEqual(conflicts.map((c) => c.field), ['personalInfo.fullName', 'personalInfo.email']);
});

// --- C. API Endpoint Tests ---

function createTestServer({ isAuthenticated = true, controllerDeps = {} } = {}) {
    const app = express();
    app.use(cookieParser());
    app.use(express.json());

    const authMiddleware = (req, res, next) => {
        if (!isAuthenticated) {
            return res.status(401).json({ message: 'Unauthorized: No token provided' });
        }
        req.user = { id: 'user_123', username: 'testuser' };
        next();
    };

    const controller = createResumeIntelligenceController(controllerDeps);
    app.post(
        '/api/agents/resume/analyze',
        authMiddleware,
        upload.single('resume'),
        controller.analyzeResumeController
    );
    app.patch(
        '/api/agents/resume/profile',
        authMiddleware,
        controller.updatePreferredLocationController
    );

    return new Promise((resolve) => {
        const server = app.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

test('API rejects unauthenticated request with 401', async (t) => {
    const { server, baseUrl } = await createTestServer({ isAuthenticated: false });
    t.after(() => server.close());

    const response = await fetch(`${baseUrl}/api/agents/resume/analyze`, { method: 'POST' });
    assert.equal(response.status, 401);
});

test('PATCH preferred location returns 401 for unauthenticated, 404 for missing profile, and 200 while preserving other fields', async (t) => {
    const unauth = await createTestServer({ isAuthenticated: false });
    t.after(() => unauth.server.close());
    const unauthResponse = await fetch(`${unauth.baseUrl}/api/agents/resume/profile`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ preferredLocation: { country: 'India', city: 'Pune', remoteOnly: true } })
    });
    assert.equal(unauthResponse.status, 401);

    const missing = await createTestServer({
        controllerDeps: {
            updatePreferredLocationFn: async () => null
        }
    });
    t.after(() => missing.server.close());
    const missingResponse = await fetch(`${missing.baseUrl}/api/agents/resume/profile`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ preferredLocation: { country: 'India' } })
    });
    assert.equal(missingResponse.status, 404);

    const original = {
        _id: 'prof_1',
        user: 'user_123',
        personalInfo: { fullName: 'Rohan Verma', location: 'Pune, India' },
        summary: 'Do not overwrite',
        skills: { technical: ['Node.js'] },
        preferredLocation: null
    };
    let updatedPayload = null;
    const success = await createTestServer({
        controllerDeps: {
            updatePreferredLocationFn: async ({ preferredLocation }) => {
                updatedPayload = preferredLocation;
                return { ...original, preferredLocation };
            }
        }
    });
    t.after(() => success.server.close());
    const successResponse = await fetch(`${success.baseUrl}/api/agents/resume/profile`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            preferredLocation: { country: 'India', city: 'Pune', remoteOnly: true }
        })
    });
    assert.equal(successResponse.status, 200);
    const body = await successResponse.json();
    assert.deepEqual(updatedPayload, { country: 'India', city: 'Pune', remoteOnly: true });
    assert.equal(body.profile.summary, 'Do not overwrite');
    assert.deepEqual(body.profile.skills, { technical: ['Node.js'] });
});

test('API rejects missing PDF with 400', async (t) => {
    const { server, baseUrl } = await createTestServer();
    t.after(() => server.close());

    const response = await fetch(`${baseUrl}/api/agents/resume/analyze`, {
        method: 'POST',
        body: new FormData()
    });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.match(body.message, /PDF resume/i);
});

test('API rejects non-PDF upload with 400', async (t) => {
    const { server, baseUrl } = await createTestServer();
    t.after(() => server.close());

    const form = new FormData();
    form.append('resume', new Blob(['plain text'], { type: 'text/plain' }), 'notes.txt');

    const response = await fetch(`${baseUrl}/api/agents/resume/analyze`, {
        method: 'POST',
        body: form
    });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.match(body.message, /Only PDF/i);
});

test('API returns 200 with structured candidate profile using mocked AI & persistence', async (t) => {
    const sampleProfile = createSampleProfile();
    const { server, baseUrl } = await createTestServer({
        controllerDeps: {
            extractPdfText: async () => 'Rohan Verma Resume Content',
            analyzeResumeFn: async () => sampleProfile,
            upsertProfileFn: async ({ extractedProfile }) => ({
                candidateProfile: { _id: 'prof_1', ...extractedProfile },
                conflicts: []
            })
        }
    });
    t.after(() => server.close());

    const form = new FormData();
    form.append('resume', new Blob(['%PDF-1.4 fake'], { type: 'application/pdf' }), 'resume.pdf');
    form.append('selfDescription', 'Backend developer');

    const response = await fetch(`${baseUrl}/api/agents/resume/analyze`, {
        method: 'POST',
        body: form
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, 'Resume analyzed successfully');
    assert.equal(body.data.candidateProfile.personalInfo.fullName, 'Rohan Verma');
    assert.equal(body.data.confidence, 0.88);
    assert.deepEqual(body.data.missingFields, ['personalInfo.linkedin', 'personalInfo.portfolio']);
});

// --- D. Model Consistency & Fabrication Guard Tests ---

test('agent passes shared GEMINI_MODEL constant from ai.service.js to the client', async () => {
    let capturedParams = null;
    const sample = createSampleProfile({
        skills: { technical: ['Node.js'], soft: [], tools: [], languages: [] },
        experience: [],
        education: [],
        projects: [],
        certifications: [],
        missingFields: []
    });

    const inspectingAiClient = {
        interactions: {
            async create(params) {
                capturedParams = params;
                return { output_text: JSON.stringify(sample) };
            }
        }
    };

    await analyzeResume({
        resumeText: 'Developer skilled in Node.js',
        aiClient: inspectingAiClient
    });

    assert.ok(capturedParams);
    assert.equal(capturedParams.model, GEMINI_MODEL);
});

test('fabrication guard removes ungrounded skills and records them in missingFields', async () => {
    const mockedProfile = createSampleProfile({
        skills: {
            technical: ['JavaScript', 'Node.js', 'Kubernetes'],
            soft: [],
            tools: [],
            languages: []
        },
        experience: [],
        education: [],
        projects: [],
        certifications: [],
        missingFields: ['personalInfo.linkedin']
    });

    const result = await analyzeResume({
        resumeText: 'Skills: JavaScript, Node.js',
        aiClient: createMockAiClient(JSON.stringify(mockedProfile))
    });

    assert.deepEqual(result.skills.technical, ['JavaScript', 'Node.js']);
    assert.ok(result.missingFields.includes('personalInfo.linkedin'));
    assert.ok(result.missingFields.some((entry) => entry.includes('Kubernetes')));
});

test('fabrication guard retains ungrounded experience entry but flags it in missingFields', async () => {
    const mockedProfile = createSampleProfile({
        skills: { technical: ['JavaScript'], soft: [], tools: [], languages: [] },
        experience: [
            {
                company: 'Acme Corp',
                role: 'Software Engineer',
                startDate: '2024-01',
                endDate: '2025-01',
                description: ['Built services'],
                technologies: ['JavaScript']
            }
        ],
        education: [],
        projects: [],
        certifications: [],
        missingFields: []
    });

    const result = await analyzeResume({
        resumeText: 'Software Engineer experienced in JavaScript at Beta Solutions.',
        aiClient: createMockAiClient(JSON.stringify(mockedProfile))
    });

    assert.equal(result.experience.length, 1);
    assert.equal(result.experience[0].company, 'Acme Corp');
    assert.ok(result.missingFields.some((entry) => entry.includes('Acme Corp')));
});

test('fabrication guard leaves a clean grounded profile and missingFields untouched', async () => {
    const cleanProfile = createSampleProfile({
        skills: {
            technical: ['JavaScript', 'Node.js'],
            soft: ['Communication'],
            tools: ['Git'],
            languages: ['English']
        },
        experience: [
            {
                company: 'Beta Systems',
                role: 'Backend Intern',
                startDate: '2025-01',
                endDate: '2025-06',
                description: ['Built REST APIs'],
                technologies: ['Node.js']
            }
        ],
        education: [],
        projects: [],
        certifications: [],
        missingFields: ['personalInfo.portfolio']
    });

    const result = await analyzeResume({
        resumeText: 'Backend Intern at Beta Systems. Skills: JavaScript, Node.js, Communication, Git, English.',
        aiClient: createMockAiClient(JSON.stringify(cleanProfile))
    });

    assert.deepEqual(result.skills.technical, ['JavaScript', 'Node.js']);
    assert.deepEqual(result.skills.soft, ['Communication']);
    assert.deepEqual(result.skills.tools, ['Git']);
    assert.deepEqual(result.skills.languages, ['English']);
    assert.deepEqual(result.missingFields, ['personalInfo.portfolio']);
});

test('agent retries transient 503 from Gemini via fallback model and succeeds on second attempt', async () => {
    const modelsCalled = [];
    const validProfile = createSampleProfile({
        skills: { technical: ['JavaScript', 'Node.js'], soft: [], tools: [], languages: [] },
        experience: [],
        education: [],
        projects: [],
        certifications: [],
        missingFields: []
    });

    const flakyAi = {
        interactions: {
            async create(params) {
                modelsCalled.push(params.model);
                if (modelsCalled.length === 1) {
                    const err = new Error('Gemini 503 No capacity');
                    err.status = 503;
                    throw err;
                }
                return { output_text: JSON.stringify(validProfile) };
            }
        }
    };

    const result = await analyzeResume({
        resumeText: 'Backend developer skilled in JavaScript and Node.js.',
        aiClient: flakyAi
    });

    assert.deepEqual(modelsCalled, [GEMINI_MODEL, 'gemini-3.5-flash-lite']);
    assert.deepEqual(result.skills.technical, ['JavaScript', 'Node.js']);
});

test('PATCH /api/agents/resume/profile updates full profile sections without erasing unrelated sections and enforces user scope', async (t) => {
    const { updateCandidateProfileSections } = require('../src/services/candidateProfile.service');
    const db = [
        {
            user: 'user_123',
            personalInfo: { fullName: 'Rohan Verma' },
            summary: 'Initial summary',
            skills: { technical: ['Node.js'], tools: [] },
            experience: [{ company: 'Acme', role: 'Dev', detailedDescription: 'Built APIs' }],
            projects: [],
            targetJobProfiles: [],
            async save() { return this; }
        }
    ];
    const mockModel = {
        async findOne({ user }) {
            return db.find((d) => String(d.user) === String(user)) || null;
        }
    };

    const { server, baseUrl } = await createTestServer({
        isAuthenticated: true,
        controllerDeps: {
            candidateProfileModel: mockModel,
            updateProfileSectionsFn: (args) => updateCandidateProfileSections({
                ...args,
                userModel: null
            })
        }
    });
    t.after(() => server.close());

    const res = await fetch(`${baseUrl}/api/agents/resume/profile`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            projects: [{
                name: 'ApplyMate',
                description: 'Full-stack job matching platform with Node.js and MongoDB.',
                technologies: ['Node.js', 'MongoDB']
            }],
            targetJobProfiles: [{
                targetTitle: 'Backend Developer',
                workMode: 'hybrid',
                preferredLocations: ['Bengaluru']
            }]
        })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.candidateProfile.summary, 'Initial summary');
    assert.equal(body.data.candidateProfile.experience[0].detailedDescription, 'Built APIs');
    assert.equal(body.data.candidateProfile.projects[0].name, 'ApplyMate');
    assert.equal(body.data.candidateProfile.targetJobProfiles[0].targetTitle, 'Backend Developer');

    // User B cannot update User A's profile
    const otherUserRes = await updateCandidateProfileSections({
        userId: 'user_other',
        updates: { summary: 'Hacked' },
        candidateProfileModel: mockModel,
        userModel: null
    });
    assert.equal(otherUserRes, null);
});
