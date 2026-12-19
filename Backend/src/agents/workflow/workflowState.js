const { z } = require('zod');
const { Annotation } = require('@langchain/langgraph');

const workflowStepEnum = z.enum([
    'init',
    'resume_intelligence',
    'job_discovery',
    'job_matching',
    'resume_optimization',
    'application_preparation',
    'user_input',
    'human_approval',
    'ready_to_submit',
    'submission',
    'submission_approval',
    'submission_verification',
    'manual_action_required',
    'failed',
    'completed',
    'error'
]);

const stepAuditSchema = z.object({
    step: z.string(),
    status: z.enum(['pending', 'running', 'succeeded', 'failed', 'skipped']),
    startedAt: z.string().optional(),
    finishedAt: z.string().optional(),
    error: z.string().optional()
});

const WorkflowStateSchema = z.object({
    threadId: z.string().trim().min(1),
    userId: z.string().trim().min(1),
    jobId: z.string().trim().min(1).optional(),
    input: z.object({
        resumeText: z.string().optional(),
        selfDescription: z.string().optional(),
        jobSources: z.array(z.object({
            type: z.enum(['rss', 'api', 'url']),
            url: z.string().url(),
            name: z.string().optional(),
            apiKeyEnv: z.string().optional()
        })).optional(),
        jobIds: z.array(z.string()).optional(),
        minScore: z.number().min(0).max(100).optional(),
        preferences: z.record(z.string(), z.unknown()).optional()
    }).default({}),
    currentStep: workflowStepEnum.default('init'),
    steps: z.array(stepAuditSchema).default([]),
    artifacts: z.object({
        candidateProfileId: z.string().optional(),
        jobMatchId: z.string().optional(),
        tailoredResumeId: z.string().optional(),
        applicationDraftId: z.string().optional()
    }).default({}),
    pendingUserInput: z.array(z.object({
        questionId: z.string(),
        question: z.string(),
        guidance: z.string().optional()
    })).default([]),
    approvalDecision: z.enum(['approved', 'rejected']).optional(),
    approvalNotes: z.string().optional(),
    submission: z.object({
        submissionId: z.string().optional(),
        ats: z.string().optional(),
        status: z.string().optional(),
        approvalToken: z.string().optional(),
        filledFields: z.array(z.string()).optional(),
        unfilledFields: z.array(z.string()).optional(),
        blockers: z.record(z.string(), z.unknown()).optional(),
        confirmation: z.record(z.string(), z.unknown()).optional()
    }).optional(),
    retryCount: z.record(z.string(), z.number().int().nonnegative()).default({}),
    error: z.object({
        step: z.string(),
        message: z.string(),
        code: z.string().optional()
    }).optional(),
    metadata: z.object({
        createdAt: z.string(),
        updatedAt: z.string(),
        attemptCount: z.number().int().nonnegative().default(0),
        maxRetries: z.number().int().nonnegative().default(1),
        version: z.string().default('1.0.0')
    }).default({
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        attemptCount: 0,
        maxRetries: 1,
        version: '1.0.0'
    })
});

const replace = (_prev, next) => next;

const WorkflowAnnotation = Annotation.Root({
    threadId: Annotation({ reducer: replace, default: () => '' }),
    userId: Annotation({ reducer: replace, default: () => '' }),
    jobId: Annotation({ reducer: replace, default: () => undefined }),
    input: Annotation({ reducer: replace, default: () => ({}) }),
    currentStep: Annotation({ reducer: replace, default: () => 'init' }),
    steps: Annotation({
        reducer: (prev = [], next = []) => [...prev, ...(Array.isArray(next) ? next : [next])],
        default: () => []
    }),
    artifacts: Annotation({
        reducer: (prev = {}, next = {}) => ({ ...prev, ...next }),
        default: () => ({})
    }),
    pendingUserInput: Annotation({ reducer: replace, default: () => [] }),
    approvalDecision: Annotation({ reducer: replace, default: () => undefined }),
    approvalNotes: Annotation({ reducer: replace, default: () => undefined }),
    submission: Annotation({ reducer: replace, default: () => undefined }),
    retryCount: Annotation({
        reducer: (prev = {}, next = {}) => ({ ...prev, ...next }),
        default: () => ({})
    }),
    error: Annotation({ reducer: replace, default: () => undefined }),
    metadata: Annotation({
        reducer: (prev = {}, next = {}) => ({ ...prev, ...next, updatedAt: new Date().toISOString() }),
        default: () => ({
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            attemptCount: 0,
            maxRetries: 1,
            version: '1.0.0'
        })
    })
});

module.exports = {
    WorkflowStateSchema,
    WorkflowAnnotation,
    workflowStepEnum
};
