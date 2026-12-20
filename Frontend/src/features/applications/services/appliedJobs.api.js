import { api } from '../../../api/client.js';

export async function markJobApplied({ jobId, deadlineAt, source, applyUrl, notes } = {}) {
    const response = await api.post('/api/agents/applied', {
        jobId,
        ...(deadlineAt ? { deadlineAt } : {}),
        ...(source ? { source } : {}),
        ...(applyUrl ? { applyUrl } : {}),
        ...(notes ? { notes } : {})
    });
    return response.data;
}

export async function listAppliedJobs({ page = 1, limit = 20, sort = 'deadline_asc' } = {}) {
    const response = await api.get('/api/agents/applied', {
        params: { page, limit, sort }
    });
    return response.data;
}

export async function getAppliedSummary() {
    const response = await api.get('/api/agents/applied/summary');
    return response.data;
}

export async function removeAppliedJob(jobId) {
    const response = await api.delete(`/api/agents/applied/${jobId}`);
    return response.data;
}
