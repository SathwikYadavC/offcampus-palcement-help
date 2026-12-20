const { z } = require('zod');

const nullableTrimmedString = z.string().trim().min(1).nullable().default(null);
const nullableEmailString = z.string().trim().email().nullable().default(null);
const stringList = z.array(z.string().trim().min(1)).default([]);
const nullableYear = z.union([z.number().int(), z.string().trim().min(1)]).nullable().default(null);

const personalInfoSchema = z.object({
    fullName: nullableTrimmedString,
    email: nullableEmailString,
    phone: nullableTrimmedString,
    location: nullableTrimmedString,
    linkedin: nullableTrimmedString,
    github: nullableTrimmedString,
    portfolio: nullableTrimmedString
});

const skillsSchema = z.object({
    technical: stringList,
    soft: stringList,
    tools: stringList,
    languages: stringList
});

const experienceItemSchema = z.object({
    company: z.string().trim().min(1),
    role: z.string().trim().min(1),
    startDate: nullableTrimmedString,
    endDate: nullableTrimmedString,
    description: stringList,
    technologies: stringList
});

const educationItemSchema = z.object({
    institution: z.string().trim().min(1),
    degree: z.string().trim().min(1),
    fieldOfStudy: nullableTrimmedString,
    startYear: nullableYear,
    graduationYear: nullableYear,
    grade: nullableTrimmedString
});

const projectItemSchema = z.object({
    name: z.string().trim().min(1),
    description: z.string().trim().default(''),
    technologies: stringList,
    url: nullableTrimmedString
});

const candidateProfileSchema = z.object({
    personalInfo: personalInfoSchema,
    summary: nullableTrimmedString,
    skills: skillsSchema,
    experience: z.array(experienceItemSchema).default([]),
    education: z.array(educationItemSchema).default([]),
    projects: z.array(projectItemSchema).default([]),
    certifications: stringList,
    missingFields: stringList,
    confidence: z.number().min(0).max(1),
    preferredLocation: z.object({
        country: z.string().trim().optional(),
        city: z.string().trim().optional(),
        remoteOnly: z.boolean().optional()
    }).optional()
});

function emptyToNull(value) {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value === 'string' && value.trim() === '') {
        return null;
    }
    return value;
}

function cleanStringArray(value) {
    if (!Array.isArray(value)) {
        return value;
    }
    return value
        .map((item) => (typeof item === 'string' ? item.trim() : item))
        .filter((item) => item !== '');
}

/**
 * Normalizes empty strings on nullable fields to null before Zod validation,
 * while preserving non-empty invalid values so Zod still rejects them.
 */
function normalizeCandidateProfileInput(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return raw;
    }

    const personalInfo = raw.personalInfo && typeof raw.personalInfo === 'object' && !Array.isArray(raw.personalInfo)
        ? {
            fullName: emptyToNull(raw.personalInfo.fullName),
            email: emptyToNull(raw.personalInfo.email),
            phone: emptyToNull(raw.personalInfo.phone),
            location: emptyToNull(raw.personalInfo.location),
            linkedin: emptyToNull(raw.personalInfo.linkedin),
            github: emptyToNull(raw.personalInfo.github),
            portfolio: emptyToNull(raw.personalInfo.portfolio)
        }
        : raw.personalInfo;

    const skills = raw.skills && typeof raw.skills === 'object' && !Array.isArray(raw.skills)
        ? {
            technical: cleanStringArray(raw.skills.technical ?? []),
            soft: cleanStringArray(raw.skills.soft ?? []),
            tools: cleanStringArray(raw.skills.tools ?? []),
            languages: cleanStringArray(raw.skills.languages ?? [])
        }
        : raw.skills;

    const experience = Array.isArray(raw.experience)
        ? raw.experience.map((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return item;
            }
            return {
                ...item,
                startDate: emptyToNull(item.startDate),
                endDate: emptyToNull(item.endDate),
                description: cleanStringArray(item.description ?? []),
                technologies: cleanStringArray(item.technologies ?? [])
            };
        })
        : raw.experience;

    const education = Array.isArray(raw.education)
        ? raw.education.map((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return item;
            }
            return {
                ...item,
                fieldOfStudy: emptyToNull(item.fieldOfStudy),
                startYear: emptyToNull(item.startYear),
                graduationYear: emptyToNull(item.graduationYear),
                grade: emptyToNull(item.grade)
            };
        })
        : raw.education;

    const projects = Array.isArray(raw.projects)
        ? raw.projects.map((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return item;
            }
            return {
                ...item,
                description: typeof item.description === 'string' ? item.description.trim() : item.description,
                technologies: cleanStringArray(item.technologies ?? []),
                url: emptyToNull(item.url)
            };
        })
        : raw.projects;

    return {
        ...raw,
        personalInfo,
        summary: emptyToNull(raw.summary),
        skills,
        experience,
        education,
        projects,
        certifications: cleanStringArray(raw.certifications ?? []),
        missingFields: cleanStringArray(raw.missingFields ?? [])
    };
}

module.exports = {
    candidateProfileSchema,
    personalInfoSchema,
    skillsSchema,
    experienceItemSchema,
    educationItemSchema,
    projectItemSchema,
    normalizeCandidateProfileInput
};
