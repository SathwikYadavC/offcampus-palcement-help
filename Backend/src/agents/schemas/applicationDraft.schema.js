const { z } = require('zod');

const CoverLetterDraftSchema = z.object({
    greeting: z.string().trim().min(1),
    body: z.array(z.string().trim().min(1)).min(1),
    closing: z.string().trim().min(1),
    signature: z.string().trim().min(1)
});

const CoverLetterSchema = CoverLetterDraftSchema.extend({
    wordCount: z.number().int().nonnegative(),
    removedContent: z.array(z.string()).default([]),
    groundingNotes: z.array(z.string()).default([])
});

const ApplicationQuestionSchema = z.object({
    id: z.string().trim().min(1),
    question: z.string().trim().min(1),
    category: z.enum([
        'personal',
        'experience',
        'skills',
        'authorization',
        'availability',
        'compensation',
        'motivation',
        'other'
    ]),
    status: z.enum(['answered', 'requires_user_input', 'not_applicable']),
    answer: z.string().trim().min(1).optional(),
    answerSource: z.enum(['profile', 'llm', 'user']).optional(),
    requiresUserInput: z.boolean(),
    userGuidance: z.string().trim().min(1).optional(),
    reasoning: z.string().trim().min(1).optional()
});

const FormFieldMappingSchema = z.object({
    field: z.string().trim().min(1),
    label: z.string().trim().min(1),
    value: z.string().optional(),
    source: z.enum([
        'profile',
        'tailored_resume',
        'application_draft',
        'requires_user_input',
        'not_applicable',
        'user'
    ]),
    requiresUserInput: z.boolean(),
    notes: z.string().trim().min(1).optional()
});

const userInputRequiredItemSchema = z.object({
    questionId: z.string().trim().min(1),
    question: z.string().trim().min(1),
    guidance: z.string().trim().min(1).optional()
});

const ApplicationDraftSchema = z.object({
    userId: z.string().trim().min(1),
    jobId: z.string().trim().min(1),
    matchId: z.string().trim().min(1).optional(),
    tailoredResumeId: z.string().trim().min(1).optional(),
    targetRole: z.object({
        title: z.string().trim().min(1),
        company: z.string().trim().min(1)
    }),
    coverLetter: CoverLetterSchema,
    questions: z.array(ApplicationQuestionSchema).default([]),
    formFieldMapping: z.array(FormFieldMappingSchema).default([]),
    userInputRequired: z.array(userInputRequiredItemSchema).default([]),
    status: z.enum(['draft', 'ready_for_review', 'ready_to_submit']),
    metadata: z.object({
        generatedAt: z.string().trim().min(1),
        preparationVersion: z.string().trim().min(1),
        jobSkillsSource: z.enum(['deterministic', 'gemini', 'mixed']).optional(),
        matchScore: z.number().min(0).max(100).optional()
    })
});

module.exports = {
    CoverLetterDraftSchema,
    CoverLetterSchema,
    ApplicationQuestionSchema,
    FormFieldMappingSchema,
    ApplicationDraftSchema
};
