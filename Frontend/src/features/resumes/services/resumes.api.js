import { api } from '../../../api/client.js';

export async function listResumes({ page = 1, limit = 20 } = {}) {
    const response = await api.get('/api/agents/resume-optimization', {
        params: { page, limit }
    });
    return response.data;
}

export async function getResume(jobId) {
    const response = await api.get(`/api/agents/resume-optimization/${jobId}`);
    return response.data;
}

export async function downloadResumePdf(jobId) {
    const response = await api.get(`/api/agents/resume-optimization/${jobId}/pdf`, {
        responseType: 'blob'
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

export async function deleteResume(jobId) {
    const response = await api.delete(`/api/agents/resume-optimization/${jobId}`);
    return response.data;
}
