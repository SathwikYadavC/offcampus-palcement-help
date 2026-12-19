import { api } from '../../../api/client.js';
import { getCandidateProfile } from '../../resume-intelligence/services/resumeIntelligence.api.js';

export async function analyzeResume({ resumeFile, selfDescription, signal } = {}) {
    const formData = new FormData();
    if (resumeFile) {
        formData.append('resume', resumeFile);
    }
    if (selfDescription) {
        formData.append('selfDescription', selfDescription);
    }

    const response = await api.post('/api/agents/resume/analyze', formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        },
        ...(signal ? { signal } : {})
    });

    return response.data;
}

export { getCandidateProfile };
