import axios from 'axios';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
    withCredentials: true
});

export async function analyzeResume({ resumeFile, selfDescription }) {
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
        }
    });

    return response.data;
}

export async function getCandidateProfile() {
    const response = await api.get('/api/agents/resume/profile');
    return response.data;
}

export async function updatePreferredLocation(preferredLocation) {
    const response = await api.patch('/api/agents/resume/profile', { preferredLocation });
    return response.data;
}
