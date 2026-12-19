import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ProgressCard from '../src/components/ProgressCard.jsx';

afterEach(() => {
    cleanup();
});

describe('ProgressCard', () => {
    it('renders accessible status region, message, and optional cancel button', () => {
        const onCancel = vi.fn();
        render(
            <ProgressCard
                title="Analyzing your resume"
                message="AI is analyzing your experience and skills..."
                pulsing
                onCancel={onCancel}
                note="Please wait"
            />
        );

        const status = screen.getByRole('status');
        expect(status.getAttribute('aria-live')).toBe('polite');
        expect(screen.getByText('Analyzing your resume')).toBeTruthy();
        expect(screen.getByText('AI is analyzing your experience and skills...')).toBeTruthy();
        expect(screen.getByText('Please wait')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });
});
