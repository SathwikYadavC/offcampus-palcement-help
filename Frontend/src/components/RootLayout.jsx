import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import AppHeader from './AppHeader.jsx';
import { useAuth } from '../features/auth/hooks/useAuth.js';
import LandingPage from '../features/landing/pages/LandingPage.jsx';

const AUTH_ROUTES = new Set(['/login', '/register', '/signup']);

export function RootLayout() {
    const location = useLocation();
    const hideHeader = AUTH_ROUTES.has(location.pathname);

    return (
        <>
            <div className="page-decorative-bg" aria-hidden="true" />
            {!hideHeader && <AppHeader />}
            <Outlet />
        </>
    );
}

export function RootRoute() {
    const { loading, user } = useAuth();
    if (loading) {
        return (
            <main className="loading-screen" role="status">
                <div className="loading-spinner" aria-hidden="true"></div>
                <p>Loading...</p>
            </main>
        );
    }
    if (user) {
        return <Navigate to="/dashboard" replace />;
    }
    return <LandingPage />;
}
