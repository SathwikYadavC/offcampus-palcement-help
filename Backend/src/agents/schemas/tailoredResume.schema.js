const { z } = require('zod');

const contactSchema = z.object({
    fullName: z.string().trim().min(1).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    phone: z.string().trim().min(1).nullable().optional(),
    location: z.string().trim().min(1).nullable().optional(),
    links: z.array(z.string().trim().min(1)).default([])
});

const tailoredSkillsSchema = z.object({
    technical: z.array(z.string().trim().min(1)).default([]),
    soft: z.array(z.string().trim().min(1)).default([]),
    tools: z.array(z.string().trim().min(1)).default([]),
    languages: z.array(z.string().trim().min(1)).default([])
});

const tailoredExperienceItemSchema = z.object({
    company: z.string().trim().min(1),
    role: z.string().trim().min(1),
    startDate: z.string().trim().min(1).nullable().default(null),
    endDate: z.string().trim().min(1).nullable().default(null),
    description: z.array(z.string().trim().min(1)).default([]),
    highlights: z.array(z.string().trim().min(1)).default([])
});

const tailoredEducationItemSchema = z.object({
    institution: z.string().trim().min(1),
    degree: z.string().trim().min(1),
    fieldOfStudy: z.string().trim().min(1).nullable().default(null),
    startYear: z.union([z.number().int(), z.string().trim().min(1)]).nullable().default(null),
    graduationYear: z.union([z.number().int(), z.string().trim().min(1)]).nullable().default(null),
    grade: z.string().trim().min(1).nullable().default(null)
});

const tailoredProjectItemSchema = z.object({
    name: z.string().trim().min(1),
    description: z.string().trim().default(''),
    technologies: z.array(z.string().trim().min(1)).default([]),
    url: z.string().trim().min(1).nullable().default(null)
});

const pdfArtifactSchema = z.object({
    storage: z.enum(['local', 's3']),
    path: z.string().trim().min(1).optional(),
    key: z.string().trim().min(1).optional(),
    bytes: z.number().int().nonnegative().optional(),
    generatedAt: z.string().trim().min(1).optional()
});

const TailoredResumeDraftSchema = z.object({
    summary: z.string().trim().default(''),
    skills: tailoredSkillsSchema,
    experience: z.array(tailoredExperienceItemSchema).default([]),
    education: z.array(tailoredEducationItemSchema).default([]),
    projects: z.array(tailoredProjectItemSchema).default([]),
    certifications: z.array(z.string().trim().min(1)).default([]),
    achievements: z.array(z.string().trim().min(1)).default([])
});

const TailoredResumeSchema = z.object({
    userId: z.string().trim().min(1),
    jobId: z.string().trim().min(1),
    matchId: z.string().trim().min(1).optional(),
    targetRole: z.object({
        title: z.string().trim().min(1),
        company: z.string().trim().min(1)
    }),
    contact: contactSchema,
    summary: z.string().trim().default(''),
    skills: tailoredSkillsSchema,
    experience: z.array(tailoredExperienceItemSchema).default([]),
    education: z.array(tailoredEducationItemSchema).default([]),
    projects: z.array(tailoredProjectItemSchema).default([]),
    certifications: z.array(z.string().trim().min(1)).default([]),
    achievements: z.array(z.string().trim().min(1)).default([]),
    removedContent: z.array(z.string()).default([]),
    metadata: z.object({
        generatedAt: z.string().trim().min(1),
        optimizationVersion: z.string().trim().min(1),
        sourceMatchScore: z.number().min(0).max(100).optional(),
        jobSkillsSource: z.enum(['deterministic', 'gemini', 'mixed']).optional()
    }),
    pdf: pdfArtifactSchema.optional()
});

module.exports = {
    TailoredResumeSchema,
    TailoredResumeDraftSchema,
    pdfArtifactSchema
};
