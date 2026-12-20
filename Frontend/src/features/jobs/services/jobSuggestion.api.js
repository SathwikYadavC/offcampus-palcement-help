import { api } from '../../../api/client.js';

export async function listMyJobSuggestions({ page = 1, limit = 20 } = {}) {
    const response = await api.get('/api/agents/suggestions', {
        params: { page, limit }
    });
    return response.data;
}
