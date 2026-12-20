import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import AppliedJobsPage from '../src/features/applications/pages/AppliedJobsPage.jsx';
import * as appliedJobsApi from '../src/features/applications/services/appliedJobs.api.js';

vi.mock('../src/features/applications/services/appliedJobs.api.js', () => ({
    listAppliedJobs: vi.fn(),
    getAppliedSummary: vi.fn(),
    removeAppliedJob: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('AppliedJobsPage', () => {
    it('renders stat cards, Closing soon and Expired badges, and removes applied job', async () => {
        const soonDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        appliedJobsApi.getAppliedSummary.mockResolvedValue({
            total: 2,
            closingSoon: 1,
            pastDeadline: 1
        });
        appliedJobsApi.listAppliedJobs.mockResolvedValue({
            items: [
                {
                    _id: 'a1',
                    jobId: {
                        _id: 'j1',
                        role: { title: 'Backend Engineer' },
                        company: { name: 'Acme' },
                        location: { city: 'Bengaluru', country: 'India' },
                        applyUrl: 'https://acme.example.com/1'
                    },
                    source: 'Remotive',
                    appliedAt: '2026-12-19T10:00:00.000Z',
                    deadlineAt: soonDate
                },
                {
                    _id: 'a2',
                    jobId: {
                        _id: 'j2',
                        role: { title: 'Frontend Engineer' },
                        company: { name: 'Beta' },
                        applyUrl: 'https://beta.example.com/2'
                    },
                    source: 'Jobicy',
                    appliedAt: '2026-12-10T10:00:00.000Z',
                    deadlineAt: pastDate
                }
            ],
            pagination: { page: 1, limit: 20, total: 2, totalPages: 1 }
        });
        appliedJobsApi.removeAppliedJob.mockResolvedValue({ success: true, deleted: true });

        render(
            <MemoryRouter>
                <AppliedJobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Backend Engineer')).toBeTruthy();
        });

        expect(screen.getByText('Total applied')).toBeTruthy();
        expect(screen.getByText('Closing in <2 days')).toBeTruthy();
        expect(screen.getByText('Past deadline')).toBeTruthy();
        expect(screen.getByText('Closing soon')).toBeTruthy();
        expect(screen.getByText('Expired')).toBeTruthy();
        expect(screen.queryByText(/approval token/i)).toBeNull();
        expect(screen.queryByText(/submission/i)).toBeNull();

        const removeButtons = screen.getAllByRole('button', { name: 'Remove from applied' });
        fireEvent.click(removeButtons[0]);

        await waitFor(() => {
            expect(appliedJobsApi.removeAppliedJob).toHaveBeenCalledWith('j1');
        });
    });
});
