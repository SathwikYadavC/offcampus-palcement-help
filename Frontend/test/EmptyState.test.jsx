import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import EmptyState from '../src/components/EmptyState.jsx';

afterEach(() => {
    cleanup();
});

describe('EmptyState', () => {
    it('renders title, description, and link CTA', () => {
        render(
            <MemoryRouter>
                <EmptyState
                    title="No jobs yet"
                    description="Click below to discover jobs."
                    ctaLabel="Browse jobs"
                    ctaTo="/jobs"
                />
            </MemoryRouter>
        );
        expect(screen.getByText('No jobs yet')).toBeTruthy();
        expect(screen.getByText('Click below to discover jobs.')).toBeTruthy();
        expect(screen.getByRole('link', { name: 'Browse jobs' }).getAttribute('href')).toBe('/jobs');
    });

    it('renders button CTA when onClick is provided', () => {
        const onClick = vi.fn();
        render(<EmptyState title="Empty" ctaLabel="Retry" onClick={onClick} />);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});
