import { api } from '../../../api/client.js';

export async function ingestWhatsappJobs(payload) {
    const response = await api.post('/api/admin/whatsapp/ingest', payload);
    return response.data;
}

export async function listJobSuggestions({ status = '', minScore = '', page = 1, limit = 20 } = {}) {
    const response = await api.get('/api/admin/whatsapp/suggestions', {
        params: {
            ...(status ? { status } : {}),
            ...(minScore !== '' && minScore !== undefined && minScore !== null ? { minScore } : {}),
            page,
            limit
        }
    });
    return response.data;
}

export async function updateJobSuggestionStatus(id, status) {
    const response = await api.patch(`/api/admin/whatsapp/suggestions/${id}`, { status });
    return response.data;
}
