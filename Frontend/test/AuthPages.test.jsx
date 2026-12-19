import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Login from '../src/features/auth/pages/Login.jsx';
import Register from '../src/features/auth/pages/Register.jsx';
import { RootLayout } from '../src/components/RootLayout.jsx';
import { AuthContext } from '../src/features/auth/auth.context.jsx';
import * as authApi from '../src/features/auth/services/auth.api.js';

vi.mock('../src/features/auth/services/auth.api.js', () => ({
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    getCurrentUser: vi.fn().mockRejectedValue({ response: { status: 401 } })
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function renderWithAuth(
    ui,
    { user = null, loading = false, handleLogin = vi.fn(), handleRegister = vi.fn(), initialEntries = ['/'] } = {}
) {
    return render(
        <AuthContext.Provider
            value={{ user, setUser: vi.fn(), loading, setLoading: vi.fn(), handleLogin, handleRegister }}
        >
            <MemoryRouter initialEntries={initialEntries}>
                {ui}
            </MemoryRouter>
        </AuthContext.Provider>
    );
}

describe('Auth pages UI', () => {
    it('renders Login card with Welcome back, Log in button, dark form-input fields, and Sign up link', () => {
        renderWithAuth(<Login />, { initialEntries: ['/login'] });

        expect(screen.getByText('Welcome back')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();

        const emailInput = screen.getByLabelText('Email');
        const passwordInput = screen.getByLabelText('Password');
        expect(emailInput.className).toContain('form-input');
        expect(emailInput.getAttribute('type')).toBe('email');
        expect(passwordInput.className).toContain('form-input');
        expect(passwordInput.getAttribute('type')).toBe('password');

        expect(screen.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/register');
    });

    it('renders auth-error banner when Login API rejects', async () => {
        const handleLogin = vi.fn().mockRejectedValue({
            response: { data: { message: 'Invalid email or password' } }
        });
        renderWithAuth(<Login />, { handleLogin, initialEntries: ['/login'] });

        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.com' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
        fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

        await waitFor(() => {
            expect(screen.getByRole('alert').textContent).toBe('Invalid email or password');
        });
    });

    it('renders Register card with Create account, Register button, form-input fields, and Log in link', () => {
        renderWithAuth(<Register />, { initialEntries: ['/register'] });

        expect(screen.getByText('Create account')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Register' })).toBeTruthy();

        const usernameInput = screen.getByLabelText('Username');
        const emailInput = screen.getByLabelText('Email');
        const passwordInput = screen.getByLabelText('Password');
        expect(usernameInput.className).toContain('form-input');
        expect(usernameInput.getAttribute('type')).toBe('text');
        expect(emailInput.className).toContain('form-input');
        expect(emailInput.getAttribute('type')).toBe('email');
        expect(passwordInput.className).toContain('form-input');
        expect(passwordInput.getAttribute('type')).toBe('password');

        expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login');
    });

    it('RootLayout hides AppHeader on /login, /register, /signup and shows it on / and /dashboard', () => {
        for (const authPath of ['/login', '/register', '/signup']) {
            renderWithAuth(
                <Routes>
                    <Route element={<RootLayout />}>
                        <Route path={authPath} element={<div>Auth View</div>} />
                    </Route>
                </Routes>,
                { initialEntries: [authPath] }
            );
            expect(screen.queryByRole('banner')).toBeNull();
            cleanup();
        }

        renderWithAuth(
            <Routes>
                <Route element={<RootLayout />}>
                    <Route path="/" element={<div>Landing View</div>} />
                </Route>
            </Routes>,
            { initialEntries: ['/'] }
        );
        expect(screen.getByRole('banner')).toBeTruthy();
        cleanup();

        renderWithAuth(
            <Routes>
                <Route element={<RootLayout />}>
                    <Route path="/dashboard" element={<div>Dashboard View</div>} />
                </Route>
            </Routes>,
            { user: { username: 'aarav' }, initialEntries: ['/dashboard'] }
        );
        expect(screen.getByRole('banner')).toBeTruthy();
    });
});
