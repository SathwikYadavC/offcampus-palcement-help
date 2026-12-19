import { api } from '../../../api/client.js';

export async function listJobs({ page = 1, limit = 10, company, remote, experienceLevel } = {}) {
    const response = await api.get('/api/agents/jobs', {
        params: {
            page,
            limit,
            ...(company ? { company } : {}),
            ...(remote !== undefined ? { remote } : {}),
            ...(experienceLevel ? { experienceLevel } : {})
        }
    });
    return response.data;
}

export async function discoverJobs() {
    const response = await api.post('/api/agents/jobs/discover');
    return response.data;
}

export async function listSubmissions({ limit = 100 } = {}) {
    const response = await api.get('/api/agents/application-automation', {
        params: { limit }
    });
    return response.data;
}
