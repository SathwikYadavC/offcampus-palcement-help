const assert = require('node:assert/strict');
const test = require('node:test');
const { z } = require('zod');
const {
    candidateProfileSchema,
    normalizeCandidateProfileInput
} = require('../src/agents/schemas/candidateProfile.schema');

function buildValidProfile() {
    return {
        personalInfo: {
            fullName: 'Aarav Sharma',
            email: 'aarav@example.com',
            phone: '+91-9876543210',
            location: 'Bengaluru, India',
            linkedin: 'https://linkedin.com/in/aarav',
            github: 'https://github.com/aarav',
            portfolio: null
        },
        summary: 'Final-year Computer Science student focused on backend APIs.',
        skills: {
            technical: ['JavaScript', 'Node.js', 'Express'],
            soft: ['Communication'],
            tools: ['Git', 'MongoDB'],
            languages: ['English']
        },
        experience: [
            {
                company: 'Acme Tech',
                role: 'Software Engineering Intern',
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
        certifications: ['AWS Cloud Practitioner'],
        missingFields: ['personalInfo.portfolio'],
        confidence: 0.9
    };
}

test('validates a complete candidate profile', () => {
    const parsed = candidateProfileSchema.parse(buildValidProfile());
    assert.equal(parsed.personalInfo.fullName, 'Aarav Sharma');
    assert.equal(parsed.confidence, 0.9);
    assert.equal(parsed.experience.length, 1);
});

test('handles missing optional fields and normalizes empty strings to null', () => {
    const input = normalizeCandidateProfileInput({
        personalInfo: {
            fullName: 'Priya Nair',
            email: '',
            phone: null,
            location: '',
            linkedin: null,
            github: null,
            portfolio: null
        },
        summary: '',
        skills: {
            technical: ['Python', ''],
            soft: [],
            tools: [],
            languages: []
        },
        experience: [],
        education: [],
        projects: [],
        certifications: [],
        missingFields: ['personalInfo.email', 'personalInfo.phone'],
        confidence: 0.65
    });

    const parsed = candidateProfileSchema.parse(input);
    assert.equal(parsed.personalInfo.email, null);
    assert.equal(parsed.summary, null);
    assert.deepEqual(parsed.skills.technical, ['Python']);
    assert.deepEqual(parsed.experience, []);
});

test('rejects invalid email format', () => {
    const profile = buildValidProfile();
    profile.personalInfo.email = 'not-an-email';
    assert.throws(() => candidateProfileSchema.parse(profile));
});

test('rejects confidence outside [0, 1]', () => {
    const tooHigh = buildValidProfile();
    tooHigh.confidence = 1.5;
    assert.throws(() => candidateProfileSchema.parse(tooHigh));

    const negative = buildValidProfile();
    negative.confidence = -0.1;
    assert.throws(() => candidateProfileSchema.parse(negative));
});

test('rejects incorrect nested structures', () => {
    const invalidNested = buildValidProfile();
    invalidNested.skills.technical = 'Node.js';
    assert.throws(() => candidateProfileSchema.parse(invalidNested));

    const missingCompany = buildValidProfile();
    missingCompany.experience = [{ role: 'Intern' }];
    assert.throws(() => candidateProfileSchema.parse(missingCompany));
});

test('generates a JSON schema compatible with Gemini response_format', () => {
    const jsonSchema = z.toJSONSchema(candidateProfileSchema);
    assert.equal(jsonSchema.type, 'object');
    assert.ok(jsonSchema.properties.personalInfo);
    assert.ok(jsonSchema.properties.confidence);
});
