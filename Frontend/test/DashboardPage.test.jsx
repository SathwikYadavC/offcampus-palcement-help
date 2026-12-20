import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DashboardPage from '../src/features/dashboard/pages/DashboardPage.jsx';
import * as dashboardApi from '../src/features/dashboard/services/dashboard.api.js';
import * as appliedJobsApi from '../src/features/applications/services/appliedJobs.api.js';
import * as resumeIntelligenceApi from '../src/features/resume-intelligence/services/resumeIntelligence.api.js';

vi.mock('../src/features/dashboard/services/dashboard.api.js', () => ({
    getCandidateProfile: vi.fn()
}));

vi.mock('../src/features/applications/services/appliedJobs.api.js', () => ({
    getAppliedSummary: vi.fn().mockResolvedValue({ total: 0, closingSoon: 0, pastDeadline: 0 }),
    listAppliedJobs: vi.fn().mockResolvedValue({ items: [] })
}));

vi.mock('../src/features/resume-intelligence/services/resumeIntelligence.api.js', () => ({
    updatePreferredLocation: vi.fn(),
    updateCandidateProfile: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('DashboardPage', () => {
    it('renders expected-role derivation from experience and top technical skills', async () => {
        dashboardApi.getCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    personalInfo: {
                        fullName: 'Aarav Sharma',
                        email: 'aarav@example.com',
                        phone: null,
                        location: 'Bengaluru'
                    },
                    experience: [{ role: 'Backend Developer', company: 'Acme', endDate: null }],
                    skills: { technical: ['Node.js', 'MongoDB'] },
                    lastAnalyzedAt: '2026-12-19T12:00:00Z'
                }
            }
        });
        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Expected role: Backend Developer — Node.js, MongoDB')).toBeTruthy();
        });
        expect(screen.getByText('No urgent deadlines. Keep applying!')).toBeTruthy();
    });

    it('renders deadline warning when closingSoon > 0', async () => {
        const soonDate = new Date(Date.now() + 20 * 60 * 60 * 1000).toISOString();
        dashboardApi.getCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    personalInfo: { fullName: 'Aarav Sharma' },
                    experience: [],
                    skills: { technical: ['Node.js'] }
                }
            }
        });
        appliedJobsApi.getAppliedSummary.mockResolvedValue({
            total: 1,
            closingSoon: 1,
            pastDeadline: 0
        });
        appliedJobsApi.listAppliedJobs.mockResolvedValue({
            items: [
                {
                    _id: 'a1',
                    jobId: { _id: 'j1', role: { title: 'Backend Intern' }, company: { name: 'Acme' } },
                    deadlineAt: soonDate
                }
            ]
        });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/1 applied job closes within 2 days\./i)).toBeTruthy();
        });
        expect(screen.getByText(/Applied to Backend Intern at Acme/i)).toBeTruthy();
    });

    it('prioritizes explicit targetJobProfiles title over experience/training and allows inline Refine', async () => {
        dashboardApi.getCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    personalInfo: { fullName: 'Aarav Sharma' },
                    experience: [{
                        role: 'Full Stack Web Development Bootcamp Training',
                        company: 'Bootcamp Inc',
                        endDate: null
                    }],
                    skills: { technical: ['Core Java', 'C++', 'Python', 'JavaScript', 'TypeScript'] },
                    targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }]
                }
            }
        });
        resumeIntelligenceApi.updateCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    personalInfo: { fullName: 'Aarav Sharma' },
                    targetJobProfiles: [{ targetTitle: 'Full Stack Software Engineer' }]
                }
            }
        });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Full Stack Developer')).toBeTruthy();
        });
        expect(screen.queryByText(/Bootcamp Training/i)).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Refine' }));
        const input = screen.getByLabelText('Target job role');
        expect(input.value).toBe('Full Stack Developer');

        fireEvent.change(input, { target: { value: 'Full Stack Software Engineer' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save role' }));

        await waitFor(() => {
            expect(resumeIntelligenceApi.updateCandidateProfile).toHaveBeenCalledWith({
                targetJobProfiles: [{ targetTitle: 'Full Stack Software Engineer' }]
            });
            expect(screen.getByText('Full Stack Software Engineer')).toBeTruthy();
        });
    });
});
