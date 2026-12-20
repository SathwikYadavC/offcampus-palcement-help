import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ProtectedRoute from '../src/components/ProtectedRoute.jsx';
import { AuthContext } from '../src/features/auth/auth.context.jsx';
import * as resumeApi from '../src/features/resume-intelligence/services/resumeIntelligence.api.js';

vi.mock('../src/features/auth/services/auth.api.js', () => ({
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    getCurrentUser: vi.fn().mockResolvedValue({ user: { username: 'aarav' } })
}));

vi.mock('../src/features/resume-intelligence/services/resumeIntelligence.api.js', () => ({
    getCandidateProfile: vi.fn(),
    analyzeResume: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('ProtectedRoute', () => {
    it('redirects to /login when unauthenticated', () => {
        render(
            <AuthContext.Provider value={{ user: null, setUser: vi.fn(), loading: false, setLoading: vi.fn() }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Routes>
                        <Route path="/login" element={<div>Login Page</div>} />
                        <Route path="/dashboard" element={<ProtectedRoute><div>Dashboard</div></ProtectedRoute>} />
                    </Routes>
                </MemoryRouter>
            </AuthContext.Provider>
        );

        expect(screen.getByText('Login Page')).toBeTruthy();
    });

    it('redirects to /onboarding when authenticated without a profile', async () => {
        resumeApi.getCandidateProfile.mockRejectedValue({ response: { status: 404 } });

        render(
            <AuthContext.Provider value={{ user: { username: 'aarav' }, setUser: vi.fn(), loading: false, setLoading: vi.fn() }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Routes>
                        <Route path="/onboarding" element={<div>Onboarding Page</div>} />
                        <Route path="/dashboard" element={<ProtectedRoute requireProfile><div>Dashboard</div></ProtectedRoute>} />
                    </Routes>
                </MemoryRouter>
            </AuthContext.Provider>
        );

        await waitFor(() => {
            expect(screen.getByText('Onboarding Page')).toBeTruthy();
        });
    });

    it('renders children when authenticated with a profile', async () => {
        resumeApi.getCandidateProfile.mockResolvedValue({ data: { candidateProfile: { _id: 'p1' } } });

        render(
            <AuthContext.Provider value={{ user: { username: 'aarav' }, setUser: vi.fn(), loading: false, setLoading: vi.fn() }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Routes>
                        <Route path="/dashboard" element={<ProtectedRoute requireProfile><div>Dashboard Content</div></ProtectedRoute>} />
                    </Routes>
                </MemoryRouter>
            </AuthContext.Provider>
        );

        await waitFor(() => {
            expect(screen.getByText('Dashboard Content')).toBeTruthy();
        });
    });

    it('renders error alert instead of redirecting on transient 500 profile fetch error', async () => {
        resumeApi.getCandidateProfile.mockRejectedValue({ response: { status: 500 } });

        render(
            <AuthContext.Provider value={{ user: { username: 'aarav' }, setUser: vi.fn(), loading: false, setLoading: vi.fn() }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Routes>
                        <Route path="/onboarding" element={<div>Onboarding Page</div>} />
                        <Route path="/dashboard" element={<ProtectedRoute requireProfile><div>Dashboard Content</div></ProtectedRoute>} />
                    </Routes>
                </MemoryRouter>
            </AuthContext.Provider>
        );

        await waitFor(() => {
            expect(screen.getByRole('alert').textContent).toContain('Could not verify your profile right now');
        });
        expect(screen.queryByText('Onboarding Page')).toBeNull();
    });
});
