import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
    getCandidateProfile,
    updateCandidateProfile
} from '../../resume-intelligence/services/resumeIntelligence.api.js';
import ProfileBuilderForm from '../../onboarding/components/ProfileBuilderForm.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';

function ProfilePage() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [savedMsg, setSavedMsg] = useState('');

    useEffect(() => {
        let active = true;
        getCandidateProfile()
            .then((res) => {
                if (!active) return;
                setProfile(res?.data?.candidateProfile || null);
            })
            .catch((err) => {
                if (!active) return;
                setError(err.response?.data?.message || 'Could not load profile.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, []);

    const handleSave = async (payload) => {
        setSaving(true);
        setError('');
        setSavedMsg('');
        try {
            const res = await updateCandidateProfile(payload);
            setProfile(res?.data?.candidateProfile || res?.profile || null);
            setSavedMsg('Profile saved to your account.');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save profile.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading profile">
                    <SkeletonCard lines={4} />
                </div>
            </main>
        );
    }

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="CANDIDATE PROFILE"
                    title="Edit your"
                    accent="profile"
                    subhead="Update your experience, projects, skills, and target job profile."
                    action={<Link className="button secondary-button" to="/dashboard">Back to Dashboard</Link>}
                />

                {error && <p className="error-text" role="alert">{error}</p>}
                {savedMsg && <p className="good-text" role="status">{savedMsg}</p>}

                {profile && (
                    <ProfileBuilderForm
                        initialProfile={profile}
                        onSave={handleSave}
                        saving={saving}
                        submitLabel="Save changes"
                        secondaryAction={
                            <button type="button" className="button secondary-button" onClick={() => navigate('/dashboard')}>
                                Go to Dashboard
                            </button>
                        }
                    />
                )}
            </div>
        </main>
    );
}

export default ProfilePage;
