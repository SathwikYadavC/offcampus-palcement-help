import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { analyzeResume } from '../services/onboarding.api.js';
import {
    getCandidateProfile,
    updateCandidateProfile,
    updatePreferredLocation
} from '../../resume-intelligence/services/resumeIntelligence.api.js';
import ProfileBuilderForm from '../components/ProfileBuilderForm.jsx';
import ProgressCard from '../../../components/ProgressCard.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import StepTimeline from '../../../components/StepTimeline.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconCheck, IconUpload } from '../../../components/icons.jsx';

function getAnalysisStage(elapsedSeconds) {
    if (elapsedSeconds >= 30) {
        return {
            message: 'Taking longer than expected — you can wait or retry.',
            pulsing: true,
            canCancel: true
        };
    }
    if (elapsedSeconds >= 15) {
        return {
            message: 'Still working — AI may be responding slowly...',
            pulsing: true,
            canCancel: false
        };
    }
    if (elapsedSeconds >= 5) {
        return {
            message: 'AI is analyzing your experience and skills...',
            pulsing: false,
            canCancel: false
        };
    }
    if (elapsedSeconds >= 2) {
        return {
            message: 'Extracting text from your PDF...',
            pulsing: false,
            canCancel: false
        };
    }
    return {
        message: 'Uploading your resume...',
        pulsing: false,
        canCancel: false
    };
}

function OnboardingPage() {
    const navigate = useNavigate();
    const fileInputRef = useRef(null);
    const abortControllerRef = useRef(null);
    const [step, setStep] = useState(1);
    const [resumeName, setResumeName] = useState('');
    const [selectedFile, setSelectedFile] = useState(null);
    const [dragOver, setDragOver] = useState(false);
    const [selfDescription, setSelfDescription] = useState('');
    const [loading, setLoading] = useState(false);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [error, setError] = useState('');
    const [analysis, setAnalysis] = useState(null);
    const [preferredCountry, setPreferredCountry] = useState('');
    const [preferredCity, setPreferredCity] = useState('');
    const [preferredRemoteOnly, setPreferredRemoteOnly] = useState(false);
    const [locationSaved, setLocationSaved] = useState(false);
    const [savingProfile, setSavingProfile] = useState(false);

    useEffect(() => {
        if (!loading) {
            setElapsedSeconds(0);
            return undefined;
        }
        const startedAt = Date.now();
        const timer = window.setInterval(() => {
            setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [loading]);

    useEffect(() => {
        return () => {
            abortControllerRef.current?.abort();
        };
    }, []);

    useEffect(() => {
        let active = true;
        getCandidateProfile()
            .then((response) => {
                if (!active) return;
                const preferred = response?.data?.candidateProfile?.preferredLocation;
                if (preferred) {
                    setPreferredCountry(preferred.country || '');
                    setPreferredCity(preferred.city || '');
                    setPreferredRemoteOnly(Boolean(preferred.remoteOnly));
                }
            })
            .catch(() => {});
        return () => { active = false; };
    }, []);

    const handleCancelAnalysis = () => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setLoading(false);
        setError('Resume analysis cancelled. You can try again anytime.');
    };

    const handleSavePreferredLocation = async (event) => {
        event.preventDefault();
        setError('');
        setLocationSaved(false);
        try {
            await updatePreferredLocation({
                country: preferredCountry,
                city: preferredCity,
                remoteOnly: preferredRemoteOnly
            });
            setLocationSaved(true);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save preferred location.');
        }
    };

    const handleFileSelect = (file) => {
        if (!file) return;
        setSelectedFile(file);
        setResumeName(file.name);
        setError('');
    };

    const handleUpload = async (event) => {
        event.preventDefault();
        setError('');
        const resumeFile = selectedFile || fileInputRef.current?.files?.[0];
        if (!resumeFile) {
            setError('Please select a PDF resume to continue.');
            return;
        }

        const controller = new AbortController();
        abortControllerRef.current = controller;
        setLoading(true);
        try {
            const response = await analyzeResume({
                resumeFile,
                selfDescription,
                signal: controller.signal
            });
            setAnalysis(response.data);
            const preferred = response?.data?.candidateProfile?.preferredLocation;
            if (preferred) {
                setPreferredCountry(preferred.country || '');
                setPreferredCity(preferred.city || '');
                setPreferredRemoteOnly(Boolean(preferred.remoteOnly));
            }
            if (typeof window !== 'undefined') {
                window.localStorage.removeItem('applymate_onboarding_profile_draft');
            }
            setStep(2);
        } catch (err) {
            if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
                setError('Resume analysis cancelled. You can try again anytime.');
            } else {
                setError(err.response?.data?.message || 'Could not analyze your resume. Please try again.');
            }
        } finally {
            abortControllerRef.current = null;
            setLoading(false);
        }
    };

    const handleSaveFullProfile = async (payload) => {
        setSavingProfile(true);
        setError('');
        try {
            const preferredLocation = {
                country: preferredCountry,
                city: preferredCity,
                remoteOnly: preferredRemoteOnly
            };
            const res = await updateCandidateProfile({ ...payload, preferredLocation });
            setAnalysis((prev) => ({
                ...(prev || {}),
                candidateProfile: res?.data?.candidateProfile || res?.profile || payload
            }));
            setStep(3);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save your profile.');
        } finally {
            setSavingProfile(false);
        }
    };

    const profile = analysis?.candidateProfile;
    const missingFields = analysis?.missingFields ?? profile?.missingFields ?? [];

    const timelineSteps = [
        { label: 'Upload', status: step > 1 ? 'done' : 'current' },
        { label: 'Review', status: step > 2 ? 'done' : step === 2 ? 'current' : 'pending' },
        { label: 'Ready', status: step === 3 ? 'current' : 'pending' }
    ];

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow={`ONBOARDING · STEP ${step} OF 3`}
                    title="Set up your"
                    accent="Candidate Profile"
                    subhead="Upload your PDF resume so ApplyMate AI can extract verified skills and experience."
                />

                <div className="surface-card" style={{ marginBottom: '1.25rem' }}>
                    <StepTimeline steps={timelineSteps} orientation="horizontal" />
                </div>

                {step === 1 && (
                    <section className="surface-card" aria-label="Upload resume">
                        <h2>Step 1 — Upload your resume</h2>
                        <form onSubmit={handleUpload} className="stack-form">
                            <label
                                htmlFor="onboarding-resume"
                                className={`drop-zone${dragOver ? ' is-dragover' : ''}`}
                                onDragOver={(e) => {
                                    e.preventDefault();
                                    setDragOver(true);
                                }}
                                onDragLeave={() => setDragOver(false)}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    setDragOver(false);
                                    handleFileSelect(e.dataTransfer?.files?.[0]);
                                }}
                            >
                                <span className="icon-tile"><IconUpload size={20} /></span>
                                <strong>{resumeName || 'Drop your PDF here, or click to browse'}</strong>
                                <span className="muted-text">PDF format · Max 3 MB</span>
                                <input
                                    ref={fileInputRef}
                                    id="onboarding-resume"
                                    type="file"
                                    accept=".pdf,application/pdf"
                                    onChange={(e) => handleFileSelect(e.target.files?.[0])}
                                />
                            </label>

                            <div className="form-field">
                                <label htmlFor="onboarding-self-desc">
                                    Optional self-description ({selfDescription.length}/500)
                                </label>
                                <textarea
                                    id="onboarding-self-desc"
                                    rows={4}
                                    maxLength={500}
                                    value={selfDescription}
                                    onChange={(e) => setSelfDescription(e.target.value)}
                                    placeholder="Tell us about yourself, your goals, and any skills not in your resume"
                                />
                            </div>

                            {error && <p className="error-text" role="alert">{error}</p>}

                            <button className="button primary-button" type="submit" disabled={loading}>
                                {loading ? 'Analyzing resume...' : 'Analyze my resume'}
                            </button>
                        </form>
                        {loading && (() => {
                            const stage = getAnalysisStage(elapsedSeconds);
                            return (
                                <ProgressCard
                                    title="Analyzing your resume"
                                    message={stage.message}
                                    pulsing={stage.pulsing}
                                    onCancel={stage.canCancel ? handleCancelAnalysis : null}
                                />
                            );
                        })()}
                    </section>
                )}

                {step === 2 && profile && (
                    <section className="surface-card stack-form" aria-label="Review profile">
                        <h2>Step 2 — Review & edit your profile</h2>
                        {missingFields.length > 0 && (
                            <div className="warning-banner">
                                <strong>Missing fields:</strong> {missingFields.join(', ')} — you can add these below.
                            </div>
                        )}

                        <div className="review-section">
                            <p className="section-label">PREFERRED LOCATION</p>
                            <div className="review-grid">
                                <label className="form-field">
                                    <span>Country</span>
                                    <input
                                        value={preferredCountry}
                                        onChange={(e) => setPreferredCountry(e.target.value)}
                                        placeholder="Country"
                                    />
                                </label>
                                <label className="form-field">
                                    <span>City</span>
                                    <input
                                        value={preferredCity}
                                        onChange={(e) => setPreferredCity(e.target.value)}
                                        placeholder="City"
                                    />
                                </label>
                            </div>
                            <label className="badge-row" style={{ cursor: 'pointer', marginTop: '0.5rem' }}>
                                <input
                                    type="checkbox"
                                    checked={preferredRemoteOnly}
                                    onChange={(e) => setPreferredRemoteOnly(e.target.checked)}
                                />
                                <span>Only remote jobs</span>
                            </label>
                            <div className="action-row" style={{ marginTop: '0.5rem' }}>
                                <button type="button" className="button secondary-button" onClick={handleSavePreferredLocation}>
                                    Save preferred location
                                </button>
                                {locationSaved && <span className="good-text" role="status">Saved</span>}
                            </div>
                        </div>

                        {error && <p className="error-text" role="alert">{error}</p>}

                        <ProfileBuilderForm
                            initialProfile={profile}
                            onSave={handleSaveFullProfile}
                            saving={savingProfile}
                            submitLabel="Save profile & continue"
                            storageKey="applymate_onboarding_profile_draft"
                            secondaryAction={
                                <button className="button secondary-button" type="button" onClick={() => setStep(1)}>
                                    Re-upload
                                </button>
                            }
                        />
                    </section>
                )}

                {step === 3 && (
                    <section aria-label="Onboarding complete">
                        <EmptyState
                            icon={<IconCheck size={28} />}
                            title="Your profile is ready. Let's find you some jobs."
                            description="You can now discover matched opportunities, tailor resumes, or re-upload anytime."
                            ctaLabel="Go to dashboard"
                            onClick={() => navigate('/dashboard')}
                        />
                        <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                            <button
                                className="button secondary-button"
                                type="button"
                                onClick={() => navigate('/jobs')}
                            >
                                Discover jobs now
                            </button>
                        </div>
                    </section>
                )}
            </div>
        </main>
    );
}

export default OnboardingPage;
