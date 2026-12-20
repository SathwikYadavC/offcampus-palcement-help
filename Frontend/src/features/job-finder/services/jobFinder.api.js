import { api } from '../../../api/client.js';

export async function findJobLinks(payload = {}) {
    const response = await api.post('/api/agents/job-finder/find', payload);
    return response.data;
}
