import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import OnboardingPage from '../src/features/onboarding/pages/OnboardingPage.jsx';
import * as onboardingApi from '../src/features/onboarding/services/onboarding.api.js';
import * as resumeApi from '../src/features/resume-intelligence/services/resumeIntelligence.api.js';

vi.mock('../src/features/onboarding/services/onboarding.api.js', () => ({
    analyzeResume: vi.fn()
}));

vi.mock('../src/features/resume-intelligence/services/resumeIntelligence.api.js', () => ({
    getCandidateProfile: vi.fn().mockRejectedValue({ response: { status: 404 } }),
    updatePreferredLocation: vi.fn(),
    updateCandidateProfile: vi.fn()
}));

beforeEach(() => {
    window.localStorage.clear();
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('OnboardingPage & ProfileBuilderForm', () => {
    it('extracts resume, allows editing all sections, adding experience/project/target role, and saving', async () => {
        onboardingApi.analyzeResume.mockResolvedValue({
            data: {
                candidateProfile: {
                    personalInfo: { fullName: 'Aarav Sharma', email: 'aarav@example.com' },
                    summary: 'Initial AI summary',
                    skills: { technical: ['Node.js'] },
                    experience: [{ company: 'Acme', role: 'Backend Dev', description: ['Built REST APIs'] }],
                    education: [],
                    projects: [],
                    certifications: []
                },
                missingFields: []
            }
        });
        resumeApi.updateCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    personalInfo: { fullName: 'Aarav K. Sharma', email: 'aarav@example.com' }
                }
            }
        });

        const { container } = render(
            <MemoryRouter>
                <OnboardingPage />
            </MemoryRouter>
        );

        const fileInput = container.querySelector('#onboarding-resume');
        const file = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' });
        fireEvent.change(fileInput, { target: { files: [file] } });
        fireEvent.click(screen.getByRole('button', { name: 'Analyze my resume' }));

        await waitFor(() => {
            expect(screen.getByLabelText('Full name *')).toBeTruthy();
        });

        // Edit personal info
        fireEvent.change(screen.getByLabelText('Full name *'), { target: { value: 'Aarav K. Sharma' } });

        // Navigate to Work Experience and add a second experience with long description
        fireEvent.click(screen.getByRole('button', { name: '4. Work Experience' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Experience' }));
        fireEvent.change(container.querySelector('#exp-comp-1'), { target: { value: 'BetaTech' } });
        fireEvent.change(container.querySelector('#exp-role-1'), { target: { value: 'SDE-1' } });
        fireEvent.change(container.querySelector('#exp-desc-1'), {
            target: { value: 'Architected distributed queue workers and reduced p99 latency by 40%.' }
        });

        // Navigate to Projects and add a project
        fireEvent.click(screen.getByRole('button', { name: '5. Projects' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Project' }));
        fireEvent.change(container.querySelector('#proj-name-0'), { target: { value: 'ApplyMate' } });
        fireEvent.change(container.querySelector('#proj-desc-0'), {
            target: { value: 'Built end-to-end job matching and ATS resume tailoring.' }
        });

        // Navigate to My Job Profile and add a target role
        fireEvent.click(screen.getByRole('button', { name: '9. My Job Profile' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Target Role' }));
        fireEvent.change(container.querySelector('#tp-title-0'), { target: { value: 'Backend Developer' } });

        // Draft persisted in localStorage
        expect(window.localStorage.getItem('applymate_onboarding_profile_draft')).toContain('ApplyMate');

        // Navigate to Review & Save and submit
        fireEvent.click(screen.getByRole('button', { name: '10. Review & Save' }));
        fireEvent.click(screen.getByRole('button', { name: 'Save profile & continue' }));

        await waitFor(() => {
            expect(resumeApi.updateCandidateProfile).toHaveBeenCalledTimes(1);
        });

        const savedPayload = resumeApi.updateCandidateProfile.mock.calls[0][0];
        expect(savedPayload.personalInfo.fullName).toBe('Aarav K. Sharma');
        expect(savedPayload.experience.length).toBe(2);
        expect(savedPayload.experience[1].detailedDescription).toContain('Architected distributed queue workers');
        expect(savedPayload.projects[0].name).toBe('ApplyMate');
        expect(savedPayload.targetJobProfiles[0].targetTitle).toBe('Backend Developer');

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Go to dashboard' })).toBeTruthy();
        });
    });
});
