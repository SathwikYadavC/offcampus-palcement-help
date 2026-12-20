import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import AppHeader from '../src/components/AppHeader.jsx';
import { AuthContext } from '../src/features/auth/auth.context.jsx';

vi.mock('../src/features/auth/services/auth.api.js', () => ({
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    getCurrentUser: vi.fn().mockRejectedValue({ response: { status: 401 } })
}));

afterEach(cleanup);

describe('AppHeader', () => {
    it('renders Log In and Sign Up when unauthenticated', () => {
        render(
            <AuthContext.Provider value={{ user: null, setUser: vi.fn(), loading: false, setLoading: vi.fn() }}>
                <MemoryRouter>
                    <AppHeader />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        expect(screen.getByText('Log In')).toBeTruthy();
        expect(screen.getByText('Sign Up')).toBeTruthy();
        expect(screen.queryByText('Logout')).toBeNull();
    });

    it('renders nav links and Logout when authenticated', () => {
        render(
            <AuthContext.Provider value={{ user: { username: 'aarav' }, setUser: vi.fn(), loading: false, setLoading: vi.fn() }}>
                <MemoryRouter initialEntries={['/jobs']}>
                    <AppHeader />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        expect(screen.getByText('Jobs')).toBeTruthy();
        expect(screen.getByText('My Resumes')).toBeTruthy();
        expect(screen.getByText('Manual Apply')).toBeTruthy();
        expect(screen.getByText('Applied Jobs')).toBeTruthy();
        expect(screen.getByText('Workflow')).toBeTruthy();
        expect(screen.getByText('Logout')).toBeTruthy();
    });
});
