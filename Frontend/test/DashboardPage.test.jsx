import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DashboardPage from '../src/features/dashboard/pages/DashboardPage.jsx';
import * as dashboardApi from '../src/features/dashboard/services/dashboard.api.js';
import * as appliedJobsApi from '../src/features/applications/services/appliedJobs.api.js';

vi.mock('../src/features/dashboard/services/dashboard.api.js', () => ({
    getCandidateProfile: vi.fn()
}));

vi.mock('../src/features/applications/services/appliedJobs.api.js', () => ({
    getAppliedSummary: vi.fn().mockResolvedValue({ total: 0, closingSoon: 0, pastDeadline: 0 }),
    listAppliedJobs: vi.fn().mockResolvedValue({ items: [] })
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
});
