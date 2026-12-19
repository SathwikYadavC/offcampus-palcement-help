const { z } = require('zod');
const {
    WorkflowRunnerError,
    sanitizeWorkflowState,
    startWorkflow,
    resumeWorkflow,
    getWorkflowState,
    listWorkflows,
    cancelWorkflow
} = require('../agents/workflow/workflowRunner');

const startBodySchema = z.object({
    jobId: z.string().trim().min(1).optional(),
    options: z.object({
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
        force: z.boolean().optional(),
        threadId: z.string().optional()
    }).optional()
});

const resumeBodySchema = z.union([
    z.object({
        approvalDecision: z.enum(['approved', 'rejected']),
        approvalNotes: z.string().optional()
    }),
    z.object({
        submissionDecision: z.enum(['submit', 'abort']),
        approvalNotes: z.string().optional()
    }),
    z.object({
        answers: z.array(z.object({
            questionId: z.string().trim().min(1),
            answer: z.string().trim().min(1)
        })).min(1),
        fieldValues: z.array(z.object({
            field: z.string().trim().min(1),
            value: z.string().trim().min(1)
        })).optional()
    })
]);

function createWorkflowController({
    startWorkflowFn = startWorkflow,
    resumeWorkflowFn = resumeWorkflow,
    getWorkflowStateFn = getWorkflowState,
    listWorkflowsFn = listWorkflows,
    cancelWorkflowFn = cancelWorkflow
} = {}) {
    async function startWorkflowHandler(req, res) {
        const parsed = startBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Invalid workflow start payload.',
                errors: parsed.error.issues.map((i) => i.message)
            });
        }

        try {
            const opts = parsed.data.options || {};
            const { threadId, state } = await startWorkflowFn(
                req.user.id,
                {
                    ...(parsed.data.jobId ? { jobId: parsed.data.jobId } : {}),
                    ...opts
                },
                {
                    force: opts.force,
                    threadId: opts.threadId
                }
            );
            return res.status(200).json({
                success: true,
                threadId,
                state: sanitizeWorkflowState(state)
            });
        } catch (error) {
            if (error instanceof WorkflowRunnerError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Workflow start failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not start workflow.'
            });
        }
    }

    async function resumeWorkflowHandler(req, res) {
        const parsed = resumeBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: 'Invalid workflow resume payload.'
            });
        }

        try {
            const { threadId, state } = await resumeWorkflowFn(
                req.params.threadId,
                req.user.id,
                parsed.data
            );
            return res.status(200).json({
                success: true,
                threadId,
                state: sanitizeWorkflowState(state)
            });
        } catch (error) {
            if (error instanceof WorkflowRunnerError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Workflow resume failed:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not resume workflow.'
            });
        }
    }

    async function getWorkflowHandler(req, res) {
        try {
            const state = await getWorkflowStateFn(req.params.threadId, req.user.id);
            if (!state) {
                return res.status(404).json({
                    success: false,
                    message: 'Workflow not found'
                });
            }
            return res.status(200).json({
                success: true,
                threadId: req.params.threadId,
                state: sanitizeWorkflowState(state)
            });
        } catch (error) {
            console.error('Failed to get workflow state:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load workflow state.'
            });
        }
    }

    async function listWorkflowsHandler(req, res) {
        try {
            const { page, limit } = req.query;
            const result = await listWorkflowsFn(req.user.id, { page, limit });
            return res.status(200).json({
                success: true,
                ...result
            });
        } catch (error) {
            console.error('Failed to list workflows:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not list workflows.'
            });
        }
    }

    async function cancelWorkflowHandler(req, res) {
        try {
            const { threadId, state } = await cancelWorkflowFn(req.params.threadId, req.user.id);
            return res.status(200).json({
                success: true,
                threadId,
                state: sanitizeWorkflowState(state)
            });
        } catch (error) {
            if (error instanceof WorkflowRunnerError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Failed to cancel workflow:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not cancel workflow.'
            });
        }
    }

    return {
        startWorkflowHandler,
        resumeWorkflowHandler,
        getWorkflowHandler,
        listWorkflowsHandler,
        cancelWorkflowHandler
    };
}

const defaultController = createWorkflowController();

module.exports = {
    createWorkflowController,
    startWorkflowHandler: defaultController.startWorkflowHandler,
    resumeWorkflowHandler: defaultController.resumeWorkflowHandler,
    getWorkflowHandler: defaultController.getWorkflowHandler,
    listWorkflowsHandler: defaultController.listWorkflowsHandler,
    cancelWorkflowHandler: defaultController.cancelWorkflowHandler
};
