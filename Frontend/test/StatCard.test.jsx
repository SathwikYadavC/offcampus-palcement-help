import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import StatCard from '../src/components/StatCard.jsx';

afterEach(() => {
    cleanup();
});

describe('StatCard', () => {
    it('renders label, value, and tone class', () => {
        const { container } = render(<StatCard label="Submitted" value={12} tone="success" />);
        expect(screen.getByText('Submitted')).toBeTruthy();
        expect(screen.getByText('12')).toBeTruthy();
        expect(container.querySelector('.stat-card.is-success')).toBeTruthy();
    });
});
