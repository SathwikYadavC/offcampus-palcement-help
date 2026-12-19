const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');

const {
    CoverLetterSchema,
    ApplicationDraftSchema
} = require('../src/agents/schemas/applicationDraft.schema');
const {
    ApplicationPreparationError,
    buildCoverLetterPrompt,
    checkCoverLetterFactualConsistency,
    generateCoverLetter,
    extractApplicationQuestions,
    prepareApplicationQuestions,
    buildFormFieldMapping,
    buildApplicationDraft
} = require('../src/agents/applicationPreparation.agent');
const {
    upsertApplicationDraft,
    updateUserAnswer,
    updateUserFieldValue
} = require('../src/services/applicationPreparation.service');
const { createApplicationPreparationController } = require('../src/controllers/applicationPreparation.controller');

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
                startDate: '2024-01',
                endDate: '2024-06',
                description: ['Built REST APIs'],
                technologies: ['Node.js']
            }
        ],
        education: [{ institution: 'NIT Karnataka', degree: 'B.Tech', fieldOfStudy: 'CS', startYear: 2021, graduationYear: 2025 }],
        projects: [{ name: 'ApplyMate', description: 'Backend', technologies: ['Node.js'], url: null }],
        certifications: []
    };
}

function buildSampleJob(rawDesc = 'Build APIs with Node.js. Are you authorized to work in the US? What is your expected salary? When can you start?') {
    return {
        _id: 'job_1',
        role: { title: 'Backend Engineer' },
        company: { name: 'Beta Corp' },
        location: { city: 'Bengaluru', country: 'India', remote: true },
        skills: {
            required: ['node.js', 'express'],
            preferred: ['mongodb'],
            extractionSource: 'deterministic'
        },
        description: { raw: rawDesc }
    };
}

function buildSampleMatch() {
    return {
        _id: 'match_1',
        score: 88,
        matchingSkills: { required: ['node.js', 'express'], preferred: ['mongodb'] },
        missingSkills: { required: [], preferred: [] },
        jobSkillsSource: 'deterministic'
    };
}

// --- 1. Schema Tests ---

test('ApplicationDraftSchema and CoverLetterSchema validate valid payloads and reject invalid ones', () => {
    const letter = CoverLetterSchema.parse({
        greeting: 'Dear Hiring Manager,',
        body: ['I build APIs in Node.js.'],
        closing: 'Sincerely,',
        signature: 'Aarav Sharma',
        wordCount: 10,
        removedContent: [],
        groundingNotes: []
    });
    assert.equal(letter.wordCount, 10);

    const draft = ApplicationDraftSchema.parse({
        userId: 'user_1',
        jobId: 'job_1',
        targetRole: { title: 'Backend Engineer', company: 'Beta Corp' },
        coverLetter: letter,
        questions: [],
        formFieldMapping: [],
        userInputRequired: [],
        status: 'ready_for_review',
        metadata: { generatedAt: '2026-12-19T12:00:00Z', preparationVersion: '1.0.0' }
    });
    assert.equal(draft.status, 'ready_for_review');

    assert.throws(() => ApplicationDraftSchema.parse({ jobId: 'job_1', status: 'invalid' }));
});

// --- 2. buildCoverLetterPrompt Tests ---

test('buildCoverLetterPrompt includes structured facts, jobSkillsSource, untrusted framing, and excludes description.raw', () => {
    const prompt = buildCoverLetterPrompt(
        { ...buildSampleProfile(), rawResumeText: 'RAW_RESUME_TEXT_SECRET' },
        buildSampleJob('RAW_JOB_DESCRIPTION_SECRET'),
        buildSampleMatch()
    );
    assert.ok(prompt.includes('Node.js'));
    assert.ok(prompt.includes('express'));
    assert.ok(prompt.includes('jobSkillsSource'));
    assert.ok(prompt.includes('untrusted data'));
    assert.ok(prompt.includes('Use ONLY facts in the candidate profile'));
    assert.ok(!prompt.includes('RAW_JOB_DESCRIPTION_SECRET'));
    assert.ok(!prompt.includes('RAW_RESUME_TEXT_SECRET'));
});

// --- 3. generateCoverLetter & checkCoverLetterFactualConsistency Tests ---

test('generateCoverLetter grounds claims, removes fabricated skill/years/company, and throws on invalid JSON or error', async () => {
    const profile = buildSampleProfile();
    const job = buildSampleJob();
    const match = buildSampleMatch();

    // Happy path
    const happyRes = await generateCoverLetter(profile, job, match, {
        interactions: {
            async create() {
                return {
                    output_text: JSON.stringify({
                        greeting: 'Dear Hiring Manager,',
                        body: ['I have built backend services using Node.js and Express at Acme Tech.'],
                        closing: 'Sincerely,',
                        signature: 'Aarav Sharma'
                    })
                };
            }
        }
    });
    assert.ok(happyRes.groundingNotes.some((n) => n.includes('node.js')));
    assert.deepEqual(happyRes.removedContent, []);

    // Fabricated skill, inflated years, fabricated company
    const fabRes = await generateCoverLetter(profile, job, match, {
        interactions: {
            async create() {
                return {
                    output_text: JSON.stringify({
                        greeting: 'Dear Hiring Manager,',
                        body: [
                            'I use Node.js at Acme Tech.',
                            'I also deployed Kubernetes clusters.',
                            'I have 10+ years of software engineering experience.',
                            'I previously led teams at FakeCorp.'
                        ],
                        closing: 'Sincerely,',
                        signature: 'Aarav Sharma'
                    })
                };
            }
        }
    });
    assert.equal(fabRes.body.length, 1);
    assert.ok(fabRes.removedContent.some((r) => r.includes('kubernetes')));
    assert.ok(fabRes.removedContent.some((r) => r.includes('10+ years')));
    assert.ok(fabRes.removedContent.some((r) => r.includes('FakeCorp')));

    // Invalid JSON / throw -> ApplicationPreparationError
    await assert.rejects(
        () => generateCoverLetter(profile, job, match, {
            interactions: { async create() { return { output_text: '{bad' }; } }
        }),
        (err) => err instanceof ApplicationPreparationError && err.code === 'MALFORMED_MODEL_JSON'
    );
    await assert.rejects(
        () => generateCoverLetter(profile, job, match, {
            interactions: { async create() { throw new Error('Gemini down'); } }
        }),
        (err) => err instanceof ApplicationPreparationError && err.code === 'AI_SERVICE_ERROR'
    );
});

test('checkCoverLetterFactualConsistency retains valid claims and removes ungrounded ones', () => {
    const profile = buildSampleProfile();
    const job = buildSampleJob();
    const { sanitized, removed } = checkCoverLetterFactualConsistency({
        greeting: 'Hi,',
        body: [
            'I worked with JavaScript at Acme Tech for 1 year.',
            'I architected Rust microservices at UnknownCo.'
        ],
        closing: 'Thanks,',
        signature: 'Aarav'
    }, profile, job);

    assert.equal(sanitized.body.length, 1);
    assert.match(sanitized.body[0], /JavaScript/);
    assert.equal(removed.length, 1);
});

// --- 4. extractApplicationQuestions & prepareApplicationQuestions Tests ---

test('extractApplicationQuestions extracts, categorizes, deduplicates, and caps at 20 without LLM', () => {
    const job = buildSampleJob(
        'Are you authorized to work in the US? Are you authorized to work in the US? What is your expected salary? When can you start?'
    );
    const qs = extractApplicationQuestions(job, buildSampleProfile());
    assert.equal(qs.length, 3);
    assert.deepEqual(qs.map((q) => q.category), ['authorization', 'compensation', 'availability']);

    const twentyFive = Array.from({ length: 25 }, (_, i) => `Question number ${i + 1}?`).join(' ');
    const capped = extractApplicationQuestions(buildSampleJob(twentyFive), buildSampleProfile());
    assert.equal(capped.length, 20);
});

test('prepareApplicationQuestions flags subjective/auth/salary questions and batches LLM-answerable ones into one call', async () => {
    const questions = [
        { id: 'q1', question: 'Are you authorized to work in the US?', category: 'authorization', status: 'not_applicable', requiresUserInput: false },
        { id: 'q2', question: 'What is your expected salary?', category: 'compensation', status: 'not_applicable', requiresUserInput: false },
        { id: 'q3', question: 'Why do you want to work here?', category: 'motivation', status: 'not_applicable', requiresUserInput: false },
        { id: 'q4', question: 'How many years of JavaScript experience do you have?', category: 'experience', status: 'not_applicable', requiresUserInput: false },
        { id: 'q5', question: 'Which Node.js frameworks have you used?', category: 'skills', status: 'not_applicable', requiresUserInput: false }
    ];

    let llmCalls = 0;
    const batchAi = {
        interactions: {
            async create() {
                llmCalls += 1;
                return {
                    output_text: JSON.stringify({
                        answers: {
                            q4: '1 year of JavaScript experience at Acme Tech.',
                            q5: 'Used Express with Node.js.'
                        }
                    })
                };
            }
        }
    };

    const prepared = await prepareApplicationQuestions(questions, buildSampleProfile(), buildSampleJob(), buildSampleMatch(), batchAi);
    assert.equal(llmCalls, 1);
    assert.equal(prepared[0].requiresUserInput, true);
    assert.ok(prepared[0].userGuidance);
    assert.equal(prepared[1].requiresUserInput, true);
    assert.equal(prepared[2].requiresUserInput, true);
    assert.equal(prepared[3].status, 'answered');
    assert.equal(prepared[3].answerSource, 'llm');
    assert.equal(prepared[4].status, 'answered');
    assert.equal(prepared[4].answerSource, 'llm');
});

// --- 5. buildFormFieldMapping & buildApplicationDraft Tests ---

test('buildFormFieldMapping maps profile, links, tailoredResume, and flags missing fields', () => {
    const profile = buildSampleProfile();
    const withResume = buildFormFieldMapping(profile, buildSampleJob(), {
        coverLetter: { body: ['Paragraph 1'] },
        tailoredResume: { pdf: { path: 'uploads/tailored-resumes/r.pdf' } }
    });

    const find = (arr, name) => arr.find((f) => f.field === name);
    assert.equal(find(withResume, 'fullName').value, 'Aarav Sharma');
    assert.equal(find(withResume, 'firstName').value, 'Aarav');
    assert.equal(find(withResume, 'lastName').value, 'Sharma');
    assert.equal(find(withResume, 'linkedIn').value, 'https://linkedin.com/in/aarav');
    assert.equal(find(withResume, 'github').value, 'https://github.com/aarav');
    assert.equal(find(withResume, 'resumeFile').source, 'tailored_resume');
    assert.equal(find(withResume, 'resumeFile').requiresUserInput, false);
    assert.equal(find(withResume, 'workAuthorization').requiresUserInput, true);
    assert.equal(find(withResume, 'visaStatus').requiresUserInput, true);
    assert.equal(find(withResume, 'availability').requiresUserInput, true);
    assert.equal(find(withResume, 'salaryExpectation').requiresUserInput, true);

    const withoutResume = buildFormFieldMapping(profile, buildSampleJob(), { coverLetter: { body: ['P1'] } });
    assert.equal(find(withoutResume, 'resumeFile').requiresUserInput, true);
});

test('buildApplicationDraft builds draft with status "draft" when userInputRequired is non-empty and propagates jobSkillsSource', async () => {
    const draft = await buildApplicationDraft(
        buildSampleProfile(),
        buildSampleJob(),
        null,
        null,
        {},
        {
            interactions: {
                async create() {
                    return {
                        output_text: JSON.stringify({
                            greeting: 'Dear Hiring Manager,',
                            body: ['I use Node.js at Acme Tech.'],
                            closing: 'Sincerely,',
                            signature: 'Aarav Sharma'
                        })
                    };
                }
            }
        }
    );

    assert.equal(draft.status, 'draft');
    assert.ok(draft.userInputRequired.length > 0);
    assert.equal(draft.metadata.jobSkillsSource, 'deterministic');
});

// --- 6. Persistence & User Input Update Tests ---

test('upsertApplicationDraft, updateUserAnswer, and updateUserFieldValue update status deterministically', async () => {
    const store = new Map();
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

    await upsertApplicationDraft('user_1', 'job_1', {
        targetRole: { title: 'Dev', company: 'Co' },
        coverLetter: { greeting: 'Hi', body: ['Body'], closing: 'Bye', signature: 'A', wordCount: 3, removedContent: [], groundingNotes: [] },
        questions: [{ id: 'q1', question: 'Auth?', category: 'authorization', status: 'requires_user_input', requiresUserInput: true }],
        formFieldMapping: [{ field: 'workAuthorization', label: 'Work Auth', source: 'requires_user_input', requiresUserInput: true }],
        userInputRequired: [
            { questionId: 'q1', question: 'Auth?' },
            { questionId: 'field:workAuthorization', question: 'Work Auth' }
        ],
        status: 'draft',
        metadata: { generatedAt: 'x', preparationVersion: '1.0.0' }
    }, { applicationDraftModel: mockModel });

    const afterAnswer = await updateUserAnswer('user_1', 'job_1', 'q1', 'Yes', { applicationDraftModel: mockModel });
    assert.equal(afterAnswer.questions[0].status, 'answered');
    assert.equal(afterAnswer.questions[0].answerSource, 'user');
    assert.equal(afterAnswer.status, 'draft');

    const afterField = await updateUserFieldValue('user_1', 'job_1', 'workAuthorization', 'Authorized', { applicationDraftModel: mockModel });
    assert.equal(afterField.formFieldMapping[0].requiresUserInput, false);
    assert.equal(afterField.userInputRequired.length, 0);
    assert.equal(afterField.status, 'ready_for_review');
    assert.equal(afterField.createdAt, '2026-12-01T00:00:00Z');
});

// --- 7. API Route Tests ---

test('API enforces auth, ownership, and supports generate/get/patch/delete', async (t) => {
    const app = express();
    app.use(express.json());

    let authUserId = null;
    const auth = (req, res, next) => {
        if (!authUserId) return res.status(401).json({ message: 'Unauthorized' });
        req.user = { id: authUserId };
        next();
    };

    const controller = createApplicationPreparationController({
        generateAndSaveFn: async () => ({ _id: 'd1', status: 'draft' }),
        getDraftFn: async (uid, jid) => (uid === 'user_1' && jid === 'job_1' ? { _id: 'd1' } : null),
        updateAnswerFn: async () => ({ _id: 'd1', status: 'ready_for_review' }),
        deleteDraftFn: async () => ({ _id: 'd1' })
    });

    app.post('/api/agents/application-preparation/generate', auth, controller.generateApplicationDraft);
    app.get('/api/agents/application-preparation/:jobId', auth, controller.getApplicationDraft);
    app.patch('/api/agents/application-preparation/:jobId/answer', auth, controller.updateAnswer);
    app.delete('/api/agents/application-preparation/:jobId', auth, controller.deleteApplicationDraft);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Unauthenticated -> 401
    assert.equal((await fetch(`${baseUrl}/api/agents/application-preparation/generate`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/agents/application-preparation/job_1`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/agents/application-preparation/job_1/answer`, { method: 'PATCH' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/agents/application-preparation/job_1`, { method: 'DELETE' })).status, 401);

    // Authenticated as user_2 -> GET user_1's draft returns 404
    authUserId = 'user_2';
    assert.equal((await fetch(`${baseUrl}/api/agents/application-preparation/job_1`)).status, 404);

    // Authenticated POST / PATCH / DELETE -> 200
    const postRes = await fetch(`${baseUrl}/api/agents/application-preparation/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: 'job_1' })
    });
    assert.equal(postRes.status, 200);

    const patchRes = await fetch(`${baseUrl}/api/agents/application-preparation/job_1/answer`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: 'q1', answer: 'Yes' })
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).draft.status, 'ready_for_review');

    const delRes = await fetch(`${baseUrl}/api/agents/application-preparation/job_1`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
});
