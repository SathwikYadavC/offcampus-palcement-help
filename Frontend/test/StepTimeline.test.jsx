import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import StepTimeline from '../src/components/StepTimeline.jsx';

afterEach(() => {
    cleanup();
});

describe('StepTimeline', () => {
    it('renders done, current, pending, and error statuses with aria-current on current step', () => {
        const { container } = render(
            <StepTimeline
                steps={[
                    { label: 'Upload', status: 'done' },
                    { label: 'Review', status: 'current' },
                    { label: 'Ready', status: 'pending' },
                    { label: 'Submit', status: 'error', error: 'Failed' }
                ]}
            />
        );
        expect(container.querySelector('.step-timeline__item.is-done')).toBeTruthy();
        expect(container.querySelector('.step-timeline__item.is-current')?.getAttribute('aria-current')).toBe('step');
        expect(container.querySelector('.step-timeline__item.is-pending')).toBeTruthy();
        expect(container.querySelector('.step-timeline__item.is-error')).toBeTruthy();
        expect(screen.getByText('Failed')).toBeTruthy();
    });
});
