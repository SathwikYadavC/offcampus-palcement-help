import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { AuthProvider } from '../src/features/auth/auth.context.jsx';
import { useAuth } from '../src/features/auth/hooks/useAuth.js';
import * as authApi from '../src/features/auth/services/auth.api.js';

vi.mock('../src/features/auth/services/auth.api.js', () => ({
    getCurrentUser: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function ConsumerA() {
    const { user, isAuthenticated } = useAuth();
    return <div data-testid="consumer-a">{isAuthenticated ? user.username : 'anon'}</div>;
}

function ConsumerB() {
    const { user, isLoading } = useAuth();
    return <div data-testid="consumer-b">{isLoading ? 'loading' : user?.username}</div>;
}

describe('AuthProvider caching', () => {
    it('fetches getCurrentUser once across multiple useAuth() consumers', async () => {
        authApi.getCurrentUser.mockResolvedValue({ user: { id: 'u1', username: 'aarav' } });

        render(
            <AuthProvider>
                <ConsumerA />
                <ConsumerB />
            </AuthProvider>
        );

        await waitFor(() => {
            expect(screen.getByTestId('consumer-a').textContent).toBe('aarav');
            expect(screen.getByTestId('consumer-b').textContent).toBe('aarav');
        });

        expect(authApi.getCurrentUser).toHaveBeenCalledTimes(1);
    });
});
