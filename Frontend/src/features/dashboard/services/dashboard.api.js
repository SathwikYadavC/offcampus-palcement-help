import { api } from '../../../api/client.js';
import { getCandidateProfile } from '../../resume-intelligence/services/resumeIntelligence.api.js';

export { getCandidateProfile };

export async function getSubmissionCounts() {
    const response = await api.get('/api/agents/application-automation', {
        params: { limit: 1 }
    });
    return response.data;
}
