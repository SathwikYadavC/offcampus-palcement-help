import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ManualApplyPage from '../src/features/manual-apply/pages/ManualApplyPage.jsx';
import * as manualApplyApi from '../src/features/manual-apply/services/manualApply.api.js';

vi.mock('../src/features/manual-apply/services/manualApply.api.js', () => ({
    discoverManualJob: vi.fn(),
    runManualMatching: vi.fn(),
    generateTailoredResume: vi.fn(),
    downloadTailoredResumePdf: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('ManualApplyPage', () => {
    it('validates URLs, runs discovery and matching, and tailors only on click', async () => {
        render(
            <MemoryRouter>
                <ManualApplyPage />
            </MemoryRouter>
        );

        fireEvent.change(screen.getByLabelText('Job URL'), { target: { value: 'ftp://example.com/job' } });
        fireEvent.click(screen.getByRole('button', { name: 'Prepare application' }));
        expect(screen.getByRole('alert').textContent).toMatch(/http:\/\/ or https:\/\//i);

        manualApplyApi.discoverManualJob.mockResolvedValue({
            listings: [{
                _id: 'job_manual',
                company: { name: 'Acme Corp' },
                role: { title: 'Backend Engineer' },
                location: { city: 'Bengaluru', country: 'India', remote: true },
                applyUrl: 'https://example.com/jobs/1'
            }],
            errors: []
        });
        manualApplyApi.runManualMatching.mockResolvedValue({
            matches: [{
                jobId: 'job_manual',
                score: 55,
                missingSkills: { required: ['Docker'] }
            }]
        });

        fireEvent.change(screen.getByLabelText('Job URL'), { target: { value: 'https://example.com/jobs/1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Prepare application' }));

        await waitFor(() => {
            expect(screen.getByText('Backend Engineer')).toBeTruthy();
        });

        expect(manualApplyApi.discoverManualJob).toHaveBeenCalledWith('https://example.com/jobs/1');
        expect(manualApplyApi.runManualMatching).toHaveBeenCalledWith('job_manual');
        expect(manualApplyApi.generateTailoredResume).not.toHaveBeenCalled();

        expect(screen.getByText('55% match')).toBeTruthy();
        expect(screen.getByText('Docker')).toBeTruthy();
        expect(screen.getByRole('link', { name: /Open job on Acme Corp site/i }).getAttribute('target')).toBe('_blank');

        manualApplyApi.generateTailoredResume.mockResolvedValue({ success: true });
        fireEvent.click(screen.getByRole('button', { name: 'Tailor resume for this job' }));

        await waitFor(() => {
            expect(manualApplyApi.generateTailoredResume).toHaveBeenCalledWith('job_manual');
            expect(screen.getByRole('button', { name: 'Download tailored resume PDF' })).toBeTruthy();
        });
    });

    it('shows discovery failure when the URL yields no listing', async () => {
        manualApplyApi.discoverManualJob.mockResolvedValue({ listings: [], errors: [{ message: 'failed' }] });

        render(
            <MemoryRouter>
                <ManualApplyPage />
            </MemoryRouter>
        );

        fireEvent.change(screen.getByLabelText('Job URL'), { target: { value: 'https://example.com/private' } });
        fireEvent.click(screen.getByRole('button', { name: 'Prepare application' }));

        await waitFor(() => {
            expect(screen.getByRole('alert').textContent).toMatch(/could not read that job URL/i);
        });
        expect(manualApplyApi.runManualMatching).not.toHaveBeenCalled();
    });
});
