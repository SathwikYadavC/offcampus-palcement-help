const { z } = require('zod');

const employmentTypeEnum = z.enum([
    'full_time',
    'part_time',
    'internship',
    'contract',
    'temporary',
    'other'
]);

const experienceLevelEnum = z.enum([
    'intern',
    'entry',
    'mid',
    'senior',
    'lead',
    'unspecified'
]);

const sourceSchema = z.object({
    type: z.enum(['rss', 'api', 'url', 'manual']),
    name: z.string().trim().min(1),
    url: z.string().url()
});

const companySchema = z.object({
    name: z.string().trim().min(1),
    website: z.string().url().optional(),
    logoUrl: z.string().url().optional()
});

const roleSchema = z.object({
    title: z.string().trim().min(1),
    department: z.string().trim().min(1).optional()
});

const locationSchema = z.object({
    city: z.string().trim().min(1).optional(),
    region: z.string().trim().min(1).optional(),
    country: z.string().trim().min(1).optional(),
    remote: z.boolean().default(false)
});

const descriptionSchema = z.object({
    raw: z.string().trim().min(1),
    summary: z.string().trim().min(1).optional()
});

const skillsSchema = z.object({
    required: z.array(z.string().trim().min(1)).default([]),
    preferred: z.array(z.string().trim().min(1)).default([]),
    extractionSource: z.enum(['deterministic', 'gemini', 'mixed']).default('deterministic')
});

const salarySchema = z.object({
    min: z.number().nonnegative().optional(),
    max: z.number().nonnegative().optional(),
    currency: z.string().trim().min(1).optional(),
    period: z.enum(['year', 'month', 'hour']).optional()
});

const metadataSchema = z.object({
    discoveredAt: z.string().trim().min(1),
    parserVersion: z.string().trim().min(1)
});

const JobListingSchema = z.object({
    source: sourceSchema,
    externalId: z.string().trim().min(1).optional(),
    fingerprint: z.string().trim().min(1),
    company: companySchema,
    role: roleSchema,
    location: locationSchema,
    employmentType: employmentTypeEnum.optional(),
    experienceLevel: experienceLevelEnum.optional(),
    description: descriptionSchema,
    skills: skillsSchema,
    postedAt: z.string().trim().min(1).optional(),
    deadlineAt: z.string().trim().min(1).optional(),
    applyUrl: z.string().url(),
    sourceUrl: z.string().url(),
    salary: salarySchema.optional(),
    metadata: metadataSchema,
    extractionConfidence: z.number().min(0).max(1)
});

module.exports = {
    JobListingSchema,
    employmentTypeEnum,
    experienceLevelEnum
};
