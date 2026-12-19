const { z } = require('zod');

const skillMatchBucketSchema = z.object({
    required: z.array(z.string().trim().min(1)).default([]),
    preferred: z.array(z.string().trim().min(1)).default([])
});

const scoreBreakdownSchema = z.object({
    skills: z.number().min(0).max(100),
    experience: z.number().min(0).max(100),
    location: z.number().min(0).max(100),
    preferences: z.number().min(0).max(100).default(0),
    notes: z.array(z.string()).default([]).optional()
});

const weightsSchema = z.object({
    skills: z.number().min(0).max(1),
    experience: z.number().min(0).max(1),
    location: z.number().min(0).max(1),
    preferences: z.number().min(0).max(1)
});

const JobMatchSchema = z.object({
    userId: z.string().trim().min(1),
    jobId: z.string().trim().min(1),
    score: z.number().int().min(0).max(100),
    scoreBreakdown: scoreBreakdownSchema,
    weights: weightsSchema,
    matchingSkills: skillMatchBucketSchema,
    missingSkills: skillMatchBucketSchema,
    explanation: z.string().trim().min(1).max(400),
    explanationSource: z.enum(['gemini', 'fallback']),
    jobSkillsSource: z.enum(['deterministic', 'gemini', 'mixed']),
    metadata: z.object({
        computedAt: z.string().trim().min(1),
        scoringVersion: z.string().trim().min(1)
    })
});

module.exports = {
    JobMatchSchema,
    scoreBreakdownSchema,
    weightsSchema
};
