import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
    analyzeResume,
    getCandidateProfile
} from '../services/resumeIntelligence.api.js';

function ResumeIntelligence() {
    const fileInputRef = useRef(null);
    const [resumeName, setResumeName] = useState('');
    const [selfDescription, setSelfDescription] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);

    useEffect(() => {
        let active = true;
        getCandidateProfile()
            .then((response) => {
                if (active && response?.data) {
                    setResult(response.data);
                }
            })
            .catch((err) => {
                if (err.response?.status !== 404) {
                    console.error('Could not load existing candidate profile:', err);
                }
            });
        return () => {
            active = false;
        };
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError('');

        const resumeFile = fileInputRef.current?.files?.[0];
        if (!resumeFile) {
            setError('Please select a PDF resume to analyze.');
            return;
        }

        setLoading(true);
        try {
            const response = await analyzeResume({ resumeFile, selfDescription });
            setResult(response.data);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                'Could not analyze your resume. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    const profile = result?.candidateProfile;
    const missingFields = result?.missingFields ?? profile?.missingFields ?? [];
    const confidence = result?.confidence ?? profile?.confidence;
    const conflicts = result?.conflicts ?? profile?.conflicts ?? [];

    return (
        <main className="home">
            <div className="home-shell">
                <nav style={{ marginBottom: '1rem' }}>
                    <Link to="/">← Back to workspace</Link>
                </nav>

                <header className="home-heading">
                    <h1>
                        Resume <span>Intelligence Agent</span>
                    </h1>
                    <p>
                        Upload your PDF resume to extract and review a structured,
                        factually grounded candidate profile.
                    </p>
                </header>

                <section className="interview-card" aria-label="Resume analyzer">
                    <form onSubmit={handleSubmit}>
                        <div className="profile-field" style={{ marginBottom: '1rem' }}>
                            <label htmlFor="agent-resume">Upload Resume (PDF, max 3 MB)</label>
                            <input
                                ref={fileInputRef}
                                id="agent-resume"
                                type="file"
                                accept=".pdf,application/pdf"
                                onChange={(e) => setResumeName(e.target.files?.[0]?.name ?? '')}
                            />
                            {resumeName && <p>Selected: {resumeName}</p>}
                        </div>

                        <div className="profile-field" style={{ marginBottom: '1rem' }}>
                            <label htmlFor="agent-self-description">
                                Optional Self-Description
                            </label>
                            <textarea
                                id="agent-self-description"
                                value={selfDescription}
                                onChange={(e) => setSelfDescription(e.target.value)}
                                placeholder="Add any clarifications or context not in your resume..."
                                rows={4}
                                style={{ width: '100%' }}
                            />
                        </div>

                        <button
                            className="button primary-button"
                            type="submit"
                            disabled={loading}
                            aria-busy={loading}
                        >
                            {loading ? 'Analyzing resume...' : 'Analyze Resume'}
                        </button>
                    </form>

                    {error && (
                        <p className="submit-error" role="alert" style={{ marginTop: '1rem' }}>
                            {error}
                        </p>
                    )}
                </section>

                {profile && (
                    <section
                        className="interview-card"
                        aria-label="Extracted candidate profile"
                        style={{ marginTop: '1.5rem' }}
                    >
                        <h2>Extracted Candidate Profile</h2>
                        <p>
                            Confidence Score:{' '}
                            <strong>
                                {typeof confidence === 'number'
                                    ? `${Math.round(confidence * 100)}%`
                                    : 'N/A'}
                            </strong>
                        </p>

                        {missingFields.length > 0 && (
                            <div style={{ marginTop: '1rem' }}>
                                <h3>Missing or Ambiguous Fields</h3>
                                <ul>
                                    {missingFields.map((field) => (
                                        <li key={field}>{field}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {conflicts.length > 0 && (
                            <div style={{ marginTop: '1rem' }}>
                                <h3>Verified Field Conflicts (Preserved)</h3>
                                <ul>
                                    {conflicts.map((conflict) => (
                                        <li key={conflict.field}>
                                            <strong>{conflict.field}</strong>: kept verified value
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div style={{ marginTop: '1rem' }}>
                            <h3>Personal Information</h3>
                            <pre style={{ whiteSpace: 'pre-wrap' }}>
                                {JSON.stringify(profile.personalInfo, null, 2)}
                            </pre>
                        </div>

                        {profile.summary && (
                            <div style={{ marginTop: '1rem' }}>
                                <h3>Summary</h3>
                                <p>{profile.summary}</p>
                            </div>
                        )}

                        <div style={{ marginTop: '1rem' }}>
                            <h3>Skills</h3>
                            <pre style={{ whiteSpace: 'pre-wrap' }}>
                                {JSON.stringify(profile.skills, null, 2)}
                            </pre>
                        </div>

                        <div style={{ marginTop: '1rem' }}>
                            <h3>Experience ({profile.experience?.length ?? 0})</h3>
                            <pre style={{ whiteSpace: 'pre-wrap' }}>
                                {JSON.stringify(profile.experience, null, 2)}
                            </pre>
                        </div>

                        <div style={{ marginTop: '1rem' }}>
                            <h3>Education ({profile.education?.length ?? 0})</h3>
                            <pre style={{ whiteSpace: 'pre-wrap' }}>
                                {JSON.stringify(profile.education, null, 2)}
                            </pre>
                        </div>

                        <div style={{ marginTop: '1rem' }}>
                            <h3>Projects ({profile.projects?.length ?? 0})</h3>
                            <pre style={{ whiteSpace: 'pre-wrap' }}>
                                {JSON.stringify(profile.projects, null, 2)}
                            </pre>
                        </div>

                        {profile.certifications?.length > 0 && (
                            <div style={{ marginTop: '1rem' }}>
                                <h3>Certifications</h3>
                                <ul>
                                    {profile.certifications.map((cert) => (
                                        <li key={cert}>{cert}</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </section>
                )}
            </div>
        </main>
    );
}

export default ResumeIntelligence;
