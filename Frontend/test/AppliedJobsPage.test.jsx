import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import AppliedJobsPage from '../src/features/applications/pages/AppliedJobsPage.jsx';
import * as applicationsApi from '../src/features/applications/services/applications.api.js';

vi.mock('../src/features/applications/services/applications.api.js', () => ({
    listSubmissions: vi.fn(),
    fetchScreenshot: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('AppliedJobsPage', () => {
    it('renders counts summary, status badges, error/blocker text, and screenshot metadata without <img>', async () => {
        applicationsApi.listSubmissions.mockResolvedValue({
            counts: {
                pending: 0,
                in_progress: 0,
                manual_action_required: 1,
                awaiting_approval: 0,
                approved: 0,
                submitting: 0,
                submitted: 1,
                failed: 1,
                aborted: 0
            },
            submissions: [
                {
                    _id: 's1',
                    jobId: 'job_1',
                    applyUrl: 'https://boards.greenhouse.io/acme/1',
                    status: 'submitted',
                    submission: { confirmationId: 'CONF-99', submittedAt: '2026-12-19T12:00:00Z' },
                    screenshots: [{ stage: 'post_submit', path: 'uploads/application-screenshots/s1/post_submit.png', capturedAt: '2026-12-19T12:00:00Z' }]
                },
                {
                    _id: 's2',
                    jobId: 'job_2',
                    applyUrl: 'https://jobs.lever.co/beta/2',
                    status: 'manual_action_required',
                    detection: { captcha: true, detail: 'CAPTCHA detected' },
                    screenshots: []
                },
                {
                    _id: 's3',
                    jobId: 'job_3',
                    applyUrl: 'https://jobs.lever.co/gamma/3',
                    status: 'failed',
                    error: { code: 'SUBMISSION_UNVERIFIED', message: 'verify manually on the company site' },
                    screenshots: []
                }
            ],
            pagination: { page: 1, limit: 20, total: 3, totalPages: 1 }
        });

        const { container } = render(<MemoryRouter><AppliedJobsPage /></MemoryRouter>);

        await waitFor(() => {
            expect(screen.getByText('Submitted: 1')).toBeTruthy();
        });

        expect(screen.getByText('CONF-99')).toBeTruthy();
        expect(screen.getByText('CAPTCHA detected')).toBeTruthy();
        expect(screen.getByText(/We could not confirm the submission/i)).toBeTruthy();
        expect(screen.getByText('Screenshot captured: After submit (2026-12-19T12:00:00Z)')).toBeTruthy();
        expect(container.querySelectorAll('img').length).toBe(0);

        applicationsApi.fetchScreenshot.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
        const origCreateObj = window.URL.createObjectURL;
        const origRevokeObj = window.URL.revokeObjectURL;
        window.URL.createObjectURL = vi.fn(() => 'blob:mock-screenshot-url');
        window.URL.revokeObjectURL = vi.fn();

        try {
            fireEvent.click(screen.getByRole('button', { name: 'View screenshot' }));
            await waitFor(() => {
                expect(applicationsApi.fetchScreenshot).toHaveBeenCalledWith('job_1', 'post_submit');
                expect(window.URL.createObjectURL).toHaveBeenCalled();
                expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:mock-screenshot-url');
            });
        } finally {
            window.URL.createObjectURL = origCreateObj;
            window.URL.revokeObjectURL = origRevokeObj;
        }
    });
});
