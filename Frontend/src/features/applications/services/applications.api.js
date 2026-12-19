import { api } from '../../../api/client.js';

export async function listSubmissions({ page = 1, limit = 20 } = {}) {
    const response = await api.get('/api/agents/application-automation', {
        params: { page, limit }
    });
    return response.data;
}

export async function getSubmission(jobId) {
    const response = await api.get(`/api/agents/application-automation/${jobId}`);
    return response.data;
}

export async function prepareSubmission(jobId) {
    const response = await api.post(`/api/agents/application-automation/${jobId}/prepare`);
    return response.data;
}

export async function submitApproved(jobId, approvalToken) {
    const response = await api.post(`/api/agents/application-automation/${jobId}/submit`, {
        approvalToken
    });
    return response.data;
}

export async function getApplicationDraft(jobId) {
    const response = await api.get(`/api/agents/application-preparation/${jobId}`);
    return response.data;
}

export async function generateApplicationDraft(jobId) {
    const response = await api.post('/api/agents/application-preparation/generate', {
        jobId,
        useMatch: true,
        useTailoredResume: true
    });
    return response.data;
}

export async function updateAnswer(jobId, questionId, answer) {
    const response = await api.patch(`/api/agents/application-preparation/${jobId}/answer`, {
        questionId,
        answer
    });
    return response.data;
}

export async function updateField(jobId, field, value) {
    const response = await api.patch(`/api/agents/application-preparation/${jobId}/field`, {
        field,
        value
    });
    return response.data;
}

export async function fetchScreenshot(jobId, stage) {
    const response = await api.get(
        `/api/agents/application-automation/${jobId}/screenshots/${encodeURIComponent(stage)}`,
        { responseType: 'blob' }
    );
    return response.data;
}
