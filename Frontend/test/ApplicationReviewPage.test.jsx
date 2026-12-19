import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ApplicationReviewPage from '../src/features/applications/pages/ApplicationReviewPage.jsx';
import * as applicationsApi from '../src/features/applications/services/applications.api.js';
import * as workflowApi from '../src/features/workflow/services/workflow.api.js';

vi.mock('../src/features/applications/services/applications.api.js', () => ({
    getApplicationDraft: vi.fn(),
    generateApplicationDraft: vi.fn(),
    getSubmission: vi.fn(),
    prepareSubmission: vi.fn(),
    submitApproved: vi.fn(),
    updateAnswer: vi.fn(),
    updateField: vi.fn()
}));

vi.mock('../src/features/workflow/services/workflow.api.js', () => ({
    listWorkflows: vi.fn(),
    resumeWorkflow: vi.fn(),
    startWorkflow: vi.fn()
}));

afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
});

const baseDraft = (status = 'ready_for_review') => ({
    _id: 'd1',
    jobId: 'job_1',
    status,
    targetRole: { title: 'Backend Engineer', company: 'Beta Corp' },
    coverLetter: {
        greeting: 'Dear Hiring Manager,',
        body: ['I build Node.js APIs.'],
        closing: 'Sincerely,',
        signature: 'Aarav',
        wordCount: 7
    },
    questions: [],
    formFieldMapping: []
});

describe('ApplicationReviewPage', () => {
    it('Gate 1 Approve resumes workflow in human_approval state', async () => {
        applicationsApi.getApplicationDraft.mockResolvedValue({ draft: baseDraft('ready_for_review') });
        applicationsApi.getSubmission.mockRejectedValue({ response: { status: 404 } });
        workflowApi.listWorkflows.mockResolvedValue({
            workflows: [{ threadId: 'th_1', jobId: 'job_1', currentStep: 'human_approval' }]
        });
        workflowApi.resumeWorkflow.mockResolvedValue({ state: { currentStep: 'submission_approval' } });

        render(
            <MemoryRouter initialEntries={['/applications/job_1']}>
                <Routes>
                    <Route path="/applications/:jobId" element={<ApplicationReviewPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

        await waitFor(() => {
            expect(workflowApi.resumeWorkflow).toHaveBeenCalledWith('th_1', { approvalDecision: 'approved' });
        });
    });

    it('Gate 2 requires typed company name, calls prepare then submit with token, and never leaks token', async () => {
        const secretToken = 'super_secret_single_use_token_999';
        applicationsApi.getApplicationDraft.mockResolvedValue({ draft: baseDraft('ready_for_review') });
        applicationsApi.getSubmission.mockResolvedValue({
            submission: { _id: 'sub_1', jobId: 'job_1', status: 'awaiting_approval' }
        });
        workflowApi.listWorkflows.mockResolvedValue({ workflows: [] });
        applicationsApi.prepareSubmission.mockResolvedValue({
            status: 'awaiting_approval',
            approvalToken: secretToken,
            submission: { _id: 'sub_1', status: 'awaiting_approval' }
        });
        applicationsApi.submitApproved.mockResolvedValue({
            status: 'submitted',
            submission: { _id: 'sub_1', status: 'submitted', submission: { confirmationId: 'CONF-1' } }
        });

        render(
            <MemoryRouter initialEntries={['/applications/job_1']}>
                <Routes>
                    <Route path="/applications/:jobId" element={<ApplicationReviewPage />} />
                    <Route path="/applications" element={<div>Applied Jobs Page</div>} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Submit Application' })).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));

        const confirmBtn = screen.getByRole('button', { name: 'Confirm & Submit' });
        expect(confirmBtn.disabled).toBe(true);

        const input = screen.getByLabelText(/Company name/i);
        fireEvent.change(input, { target: { value: 'Beta Corp' } });
        expect(confirmBtn.disabled).toBe(false);

        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(applicationsApi.prepareSubmission).toHaveBeenCalledWith('job_1');
            expect(applicationsApi.submitApproved).toHaveBeenCalledWith('job_1', secretToken);
        });

        expect(screen.queryByText(secretToken)).toBeNull();
        expect(localStorage.length).toBe(0);
        expect(sessionStorage.length).toBe(0);
        expect(window.location.href).not.toContain(secretToken);
    });

    it('hides Submit button and shows manual-apply message when manual_action_required', async () => {
        applicationsApi.getApplicationDraft.mockResolvedValue({ draft: baseDraft('ready_for_review') });
        applicationsApi.getSubmission.mockResolvedValue({
            submission: { _id: 'sub_1', jobId: 'job_1', status: 'manual_action_required', detection: { detail: 'CAPTCHA' } }
        });
        workflowApi.listWorkflows.mockResolvedValue({ workflows: [] });

        render(
            <MemoryRouter initialEntries={['/applications/job_1']}>
                <Routes>
                    <Route path="/applications/:jobId" element={<ApplicationReviewPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/Auto-apply could not complete/i)).toBeTruthy();
        });
        expect(screen.queryByRole('button', { name: 'Submit Application' })).toBeNull();
    });
});
