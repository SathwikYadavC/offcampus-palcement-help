import { api } from '../../../api/client.js';

export async function discoverManualJob(url) {
    const response = await api.post('/api/agents/jobs/discover', {
        sources: [{ type: 'url', url }]
    });
    return response.data;
}

export async function runManualMatching(jobId) {
    const response = await api.post('/api/agents/matching/run', {
        jobIds: [jobId]
    });
    return response.data;
}

export async function generateTailoredResume(jobId) {
    const response = await api.post('/api/agents/resume-optimization/generate', {
        jobId,
        useMatch: true
    });
    return response.data;
}

export async function downloadTailoredResumePdf(jobId) {
    const response = await api.get(`/api/agents/resume-optimization/${jobId}/pdf`, {
        responseType: 'blob'
    });
    return response.data;
}
