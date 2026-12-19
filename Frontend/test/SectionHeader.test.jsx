import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import SectionHeader from '../src/components/SectionHeader.jsx';

afterEach(() => {
    cleanup();
});

describe('SectionHeader', () => {
    it('renders eyebrow, title, accent, subhead, and optional action', () => {
        render(
            <SectionHeader
                eyebrow="DISCOVERY"
                title="Discovered"
                accent="Jobs"
                subhead="Matched to your profile."
                action={<button type="button">Refresh</button>}
            />
        );
        expect(screen.getByText('DISCOVERY')).toBeTruthy();
        expect(screen.getByText('Matched to your profile.')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
    });
});
