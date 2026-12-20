import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../features/auth/hooks/useAuth.js';
import { getCandidateProfile } from '../features/resume-intelligence/services/resumeIntelligence.api.js';

function ProtectedRoute({ children, requireProfile = false, requireAdmin = false }) {
    const { loading, user } = useAuth();
    const [profileStatus, setProfileStatus] = useState(requireProfile ? 'checking' : 'ready');

    useEffect(() => {
        if (!requireProfile || loading || !user) {
            return;
        }
        let active = true;
        setProfileStatus('checking');

        getCandidateProfile()
            .then((res) => {
                if (!active) return;
                if (res?.data?.candidateProfile) {
                    setProfileStatus('ready');
                } else {
                    setProfileStatus('missing');
                }
            })
            .catch((err) => {
                if (!active) return;
                if (err?.response?.status === 401) {
                    setProfileStatus('unauthenticated');
                } else if (err?.response?.status === 404) {
                    setProfileStatus('missing');
                } else {
                    setProfileStatus('error');
                }
            });

        return () => {
            active = false;
        };
    }, [requireProfile, loading, user]);

    if (loading || (user && requireProfile && profileStatus === 'checking')) {
        return (
            <main className="loading-screen" role="status" aria-live="polite">
                <div className="loading-spinner" aria-hidden="true"></div>
                <p>Loading workspace...</p>
            </main>
        );
    }

    if (!user || profileStatus === 'unauthenticated') {
        return <Navigate to="/login" replace />;
    }

    if (requireAdmin && user.role !== 'admin') {
        return <Navigate to="/dashboard" replace />;
    }

    if (requireProfile && profileStatus === 'missing') {
        return <Navigate to="/onboarding" replace />;
    }

    if (requireProfile && profileStatus === 'error') {
        return (
            <main className="applymate-page">
                <div className="page-shell">
                    <p className="error-text" role="alert">
                        Could not verify your profile right now. Please refresh and try again.
                    </p>
                </div>
            </main>
        );
    }

    return children;
}

export default ProtectedRoute;
