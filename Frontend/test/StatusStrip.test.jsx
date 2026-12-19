import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import StatusStrip from '../src/components/StatusStrip.jsx';

afterEach(() => {
    cleanup();
});

describe('StatusStrip', () => {
    it('renders upload prompt when no profile exists', () => {
        render(
            <MemoryRouter>
                <StatusStrip hasProfile={false} />
            </MemoryRouter>
        );
        expect(screen.getByText(/Upload your resume/i)).toBeTruthy();
        expect(screen.getByRole('link', { name: 'Upload resume' }).getAttribute('href')).toBe('/onboarding');
    });

    it('renders ready to discover when profile exists and jobsCount is 0', () => {
        render(
            <MemoryRouter>
                <StatusStrip hasProfile jobsCount={0} />
            </MemoryRouter>
        );
        expect(screen.getByText('Ready to discover jobs')).toBeTruthy();
        expect(screen.getByRole('link', { name: 'Go to Jobs' }).getAttribute('href')).toBe('/jobs');
    });

    it('renders unscored, matches, pending approvals, and active workflow items', () => {
        render(
            <MemoryRouter>
                <StatusStrip
                    hasProfile
                    jobsCount={10}
                    unscoredCount={4}
                    matchesCount={6}
                    pendingApprovals={2}
                    activeWorkflow={{ threadId: 'th_9', currentStep: 'human_approval' }}
                />
            </MemoryRouter>
        );

        expect(screen.getByText('4 jobs ready to match')).toBeTruthy();
        expect(screen.getByText('2 applications waiting for your approval')).toBeTruthy();
        expect(screen.getByText('Workflow in progress: Waiting for your approval')).toBeTruthy();
        expect(screen.getByRole('link', { name: 'View workflow' }).getAttribute('href')).toBe('/workflow/th_9');
    });
});
