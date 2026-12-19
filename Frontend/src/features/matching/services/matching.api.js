import { api } from '../../../api/client.js';

export async function runMatching(body = {}) {
    const response = await api.post('/api/agents/matching/run', body);
    return response.data;
}

export async function listMatches({ minScore, limit, offset, sort } = {}) {
    const response = await api.get('/api/agents/matching', {
        params: {
            ...(minScore !== undefined ? { minScore } : {}),
            ...(limit !== undefined ? { limit } : {}),
            ...(offset !== undefined ? { offset } : {}),
            ...(sort ? { sort } : {})
        }
    });
    return response.data;
}
