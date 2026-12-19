import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../features/auth/hooks/useAuth.js';
import { getCandidateProfile } from '../features/resume-intelligence/services/resumeIntelligence.api.js';

function ProtectedRoute({ children, requireProfile = false }) {
    const { loading, user } = useAuth();
    const [profileStatus, setProfileStatus] = useState(requireProfile ? 'checking' : 'ready');

    useEffect(() => {
        if (!requireProfile || loading || !user) {
            return;
        }
        let active = true;
        setProfileStatus('checking');

        getCandidateProfile()
            .then(() => {
                if (active) setProfileStatus('ready');
            })
            .catch((err) => {
                if (!active) return;
                if (err?.response?.status === 404) {
                    setProfileStatus('missing');
                } else {
                    setProfileStatus('missing');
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

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    if (requireProfile && profileStatus === 'missing') {
        return <Navigate to="/onboarding" replace />;
    }

    return children;
}

export default ProtectedRoute;
