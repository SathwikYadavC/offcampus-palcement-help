import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DashboardPage from '../src/features/dashboard/pages/DashboardPage.jsx';
import * as dashboardApi from '../src/features/dashboard/services/dashboard.api.js';

vi.mock('../src/features/dashboard/services/dashboard.api.js', () => ({
    getCandidateProfile: vi.fn(),
    getSubmissionCounts: vi.fn()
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
        dashboardApi.getSubmissionCounts.mockResolvedValue({
            counts: { awaiting_approval: 0, manual_action_required: 0, submitted: 0 }
        });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Expected role: Backend Developer — Node.js, MongoDB')).toBeTruthy();
        });
    });
});
