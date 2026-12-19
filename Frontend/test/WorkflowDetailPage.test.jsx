import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import WorkflowDetailPage from '../src/features/workflow/pages/WorkflowDetailPage.jsx';
import * as workflowApi from '../src/features/workflow/services/workflow.api.js';

vi.mock('../src/features/workflow/services/workflow.api.js', () => ({
    getWorkflow: vi.fn(),
    resumeWorkflow: vi.fn(),
    cancelWorkflow: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('WorkflowDetailPage', () => {
    it('renders currentStep, steps[], and handles Approve and Cancel', async () => {
        workflowApi.getWorkflow.mockResolvedValue({
            threadId: 'th_123',
            state: {
                threadId: 'th_123',
                jobId: 'job_1',
                currentStep: 'human_approval',
                steps: [
                    { step: 'job_matching', status: 'succeeded' },
                    { step: 'application_preparation', status: 'succeeded' }
                ],
                artifacts: { candidateProfileId: 'p1', applicationDraftId: 'd1' }
            }
        });
        workflowApi.resumeWorkflow.mockResolvedValue({
            state: { currentStep: 'submission_approval', steps: [], artifacts: {} }
        });
        workflowApi.cancelWorkflow.mockResolvedValue({
            state: { currentStep: 'completed', steps: [], artifacts: {} }
        });
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

        render(
            <MemoryRouter initialEntries={['/workflow/th_123']}>
                <Routes>
                    <Route path="/workflow/:threadId" element={<WorkflowDetailPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getAllByText('Waiting for your approval').length).toBeGreaterThan(0);
        });
        expect(screen.getByText('Matching jobs')).toBeTruthy();
        expect(screen.getByText('Preparing application')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
        await waitFor(() => {
            expect(workflowApi.resumeWorkflow).toHaveBeenCalledWith('th_123', { approvalDecision: 'approved' });
        });

        fireEvent.click(screen.getByRole('button', { name: 'Cancel Workflow' }));
        await waitFor(() => {
            expect(workflowApi.cancelWorkflow).toHaveBeenCalledWith('th_123');
        });
        confirmSpy.mockRestore();
    });
});
