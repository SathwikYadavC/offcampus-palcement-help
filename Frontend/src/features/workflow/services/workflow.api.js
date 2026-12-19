import { api } from '../../../api/client.js';

export async function listWorkflows({ page = 1, limit = 20 } = {}) {
    const response = await api.get('/api/agents/workflow', {
        params: { page, limit }
    });
    return response.data;
}

export async function getWorkflow(threadId) {
    const response = await api.get(`/api/agents/workflow/${threadId}`);
    return response.data;
}

export async function resumeWorkflow(threadId, body) {
    const response = await api.post(`/api/agents/workflow/${threadId}/resume`, body);
    return response.data;
}

export async function cancelWorkflow(threadId) {
    const response = await api.post(`/api/agents/workflow/${threadId}/cancel`);
    return response.data;
}

export async function startWorkflow(body) {
    const response = await api.post('/api/agents/workflow/start', body);
    return response.data;
}
