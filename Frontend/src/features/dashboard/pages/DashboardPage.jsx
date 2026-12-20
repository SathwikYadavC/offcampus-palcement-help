import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getCandidateProfile } from '../services/dashboard.api.js';
import {
    updateCandidateProfile,
    updatePreferredLocation
} from '../../resume-intelligence/services/resumeIntelligence.api.js';
import { getAppliedSummary, listAppliedJobs } from '../../applications/services/appliedJobs.api.js';
import StatusStrip from '../../../components/StatusStrip.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import {
    IconBriefcase,
    IconCheck,
    IconClock,
    IconDocument,
    IconSearch,
    IconUser
} from '../../../components/icons.jsx';

/**
 * Derives expected job role deterministically in the frontend.
 * Prioritizes the user's explicitly saved Target Job Profile (`targetJobProfiles[0].targetTitle`)
 * before falling back to experience + top technical skills.
 */
export function deriveExpectedRole(profile) {
    if (!profile) return 'Based on your profile';
    const explicitTarget = Array.isArray(profile.targetJobProfiles)
        ? profile.targetJobProfiles.find((t) => t?.targetTitle && String(t.targetTitle).trim())
        : null;
    if (explicitTarget) {
        return String(explicitTarget.targetTitle).trim();
    }

    const exp = Array.isArray(profile.experience) ? [...profile.experience] : [];
    const topSkills = (profile.skills?.technical || []).slice(0, 5);
    const skillText = topSkills.join(', ');

    if (exp.length === 0) {
        return skillText ? `Expected role: ${skillText}` : 'Based on your profile';
    }

    exp.sort((a, b) => {
        const endA = a?.endDate ? String(a.endDate) : 'present';
        const endB = b?.endDate ? String(b.endDate) : 'present';
        if (endA === endB) return 0;
        if (endA === 'present') return -1;
        if (endB === 'present') return 1;
        return endB.localeCompare(endA);
    });

    const latestRole = exp[0]?.role;
    if (!latestRole) {
        return skillText ? `Expected role: ${skillText}` : 'Based on your profile';
    }
    return skillText
        ? `Expected role: ${latestRole} — ${skillText}`
        : `Expected role: ${latestRole}`;
}

function suggestTargetRoles(currentInput) {
    const base = String(currentInput || '').trim().toLowerCase();
    if (base.includes('full')) {
        return ['Full Stack Developer', 'Full Stack Software Engineer', 'Frontend Developer', 'Backend Developer'];
    }
    if (base.includes('front')) {
        return ['Frontend Developer', 'React Developer', 'Full Stack Developer'];
    }
    if (base.includes('back')) {
        return ['Backend Developer', 'Node.js Developer', 'Full Stack Developer'];
    }
    return ['Full Stack Developer', 'Backend Developer', 'Frontend Developer', 'Software Developer'];
}

function getInitials(name) {
    const parts = String(name || 'C').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

function DashboardPage() {
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [editingLocation, setEditingLocation] = useState(false);
    const [preferredCountry, setPreferredCountry] = useState('');
    const [preferredCity, setPreferredCity] = useState('');
    const [preferredRemoteOnly, setPreferredRemoteOnly] = useState(false);
    const [locationSaved, setLocationSaved] = useState(false);
    const [editingRole, setEditingRole] = useState(false);
    const [targetRoleInput, setTargetRoleInput] = useState('');
    const [roleSaved, setRoleSaved] = useState(false);
    const [appliedSummary, setAppliedSummary] = useState({ total: 0, closingSoon: 0, pastDeadline: 0 });
    const [closingSoonJobs, setClosingSoonJobs] = useState([]);

    useEffect(() => {
        let active = true;
        Promise.all([
            getCandidateProfile(),
            getAppliedSummary().catch(() => ({ total: 0, closingSoon: 0, pastDeadline: 0 })),
            listAppliedJobs({ limit: 5, sort: 'deadline_asc' }).catch(() => ({ items: [] }))
        ])
            .then(([profileRes, summaryRes, appliedListRes]) => {
                if (!active) return;
                const candidateProfile = profileRes?.data?.candidateProfile || null;
                setProfile(candidateProfile);
                const preferred = candidateProfile?.preferredLocation;
                if (preferred) {
                    setPreferredCountry(preferred.country || '');
                    setPreferredCity(preferred.city || '');
                    setPreferredRemoteOnly(Boolean(preferred.remoteOnly));
                }
                const explicitRole = candidateProfile?.targetJobProfiles?.[0]?.targetTitle || '';
                setTargetRoleInput(explicitRole);
                setAppliedSummary({
                    total: summaryRes?.total ?? 0,
                    closingSoon: summaryRes?.closingSoon ?? 0,
                    pastDeadline: summaryRes?.pastDeadline ?? 0
                });
                const nowMs = Date.now();
                const soon = (appliedListRes?.items || []).filter((item) => {
                    if (!item.deadlineAt) return false;
                    const diff = new Date(item.deadlineAt).getTime() - nowMs;
                    return diff > 0 && diff < 48 * 60 * 60 * 1000;
                });
                setClosingSoonJobs(soon);
            })
            .catch((err) => {
                if (!active) return;
                setError(err.response?.data?.message || 'Could not load dashboard.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, []);

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading dashboard">
                    <div className="dashboard-columns">
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={2} />
                        <SkeletonCard lines={2} />
                    </div>
                </div>
            </main>
        );
    }

    if (error) {
        return (
            <main className="applymate-page">
                <div className="page-shell">
                    <p className="error-text" role="alert">{error}</p>
                </div>
            </main>
        );
    }

    const p = profile?.personalInfo || {};
    const links = [p.linkedin, p.github, p.portfolio].filter(Boolean);
    const expectedRoleText = deriveExpectedRole(profile);
    const extractedDate = profile?.lastAnalyzedAt || profile?.updatedAt;

    const preferredLocation = profile?.preferredLocation;
    const preferredLocationText = preferredLocation
        ? [
            preferredLocation.city,
            preferredLocation.country,
            preferredLocation.remoteOnly ? 'Remote only' : null
        ].filter(Boolean).join(', ') || 'Not provided'
        : 'Not provided';

    const handleSavePreferredLocation = async (event) => {
        event.preventDefault();
        setError('');
        setLocationSaved(false);
        try {
            const response = await updatePreferredLocation({
                country: preferredCountry,
                city: preferredCity,
                remoteOnly: preferredRemoteOnly
            });
            setProfile(response.profile);
            setEditingLocation(false);
            setLocationSaved(true);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save preferred location.');
        }
    };

    const handleSaveExpectedRole = async (event) => {
        event.preventDefault();
        const trimmed = targetRoleInput.trim();
        if (!trimmed) {
            setError('Please enter a target job role.');
            return;
        }
        setError('');
        setRoleSaved(false);
        try {
            const existingTargets = Array.isArray(profile?.targetJobProfiles)
                ? [...profile.targetJobProfiles]
                : [];
            if (existingTargets.length > 0) {
                existingTargets[0] = { ...existingTargets[0], targetTitle: trimmed };
            } else {
                existingTargets.push({ targetTitle: trimmed });
            }
            const response = await updateCandidateProfile({ targetJobProfiles: existingTargets });
            setProfile(response?.data?.candidateProfile || response?.profile || profile);
            setEditingRole(false);
            setRoleSaved(true);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save expected job role.');
        }
    };

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <StatusStrip
                    hasProfile={Boolean(profile)}
                />

                <SectionHeader
                    eyebrow="WORKSPACE DASHBOARD"
                    title="Welcome back,"
                    accent={p.fullName || 'Candidate'}
                    subhead="Your profile, job matches, and tailored resumes in one place."
                />

                <section className="dashboard-columns" aria-label="Profile overview">
                    <article className="surface-card">
                        <div className="job-card__header">
                            <div className="badge-row">
                                <span className="company-avatar">{getInitials(p.fullName)}</span>
                                <h2>Person Info</h2>
                            </div>
                            <span className="icon-tile"><IconUser size={18} /></span>
                        </div>
                        <dl className="info-list">
                            <div><dt>Name</dt><dd>{p.fullName || <span className="muted-text">Not provided</span>}</dd></div>
                            <div><dt>Email</dt><dd>{p.email || <span className="muted-text">Not provided</span>}</dd></div>
                            <div><dt>Phone</dt><dd>{p.phone || <span className="muted-text">Not provided</span>}</dd></div>
                            <div><dt>Location</dt><dd>{p.location || <span className="muted-text">Not provided</span>}</dd></div>
                            <div>
                                <dt>Preferred location</dt>
                                <dd>
                                    {preferredLocationText}
                                    <button
                                        type="button"
                                        className="button secondary-button"
                                        style={{ marginLeft: '0.75rem' }}
                                        onClick={() => setEditingLocation((value) => !value)}
                                    >
                                        Edit
                                    </button>
                                </dd>
                            </div>
                        </dl>
                        {editingLocation && (
                            <form onSubmit={handleSavePreferredLocation} className="stack-form" style={{ marginTop: '0.75rem' }}>
                                <div className="form-field">
                                    <label className="form-label" htmlFor="dashboard-preferred-country">Country</label>
                                    <input
                                        id="dashboard-preferred-country"
                                        className="form-input"
                                        value={preferredCountry}
                                        onChange={(e) => setPreferredCountry(e.target.value)}
                                        placeholder="e.g., India"
                                    />
                                </div>
                                <div className="form-field">
                                    <label className="form-label" htmlFor="dashboard-preferred-city">City</label>
                                    <input
                                        id="dashboard-preferred-city"
                                        className="form-input"
                                        value={preferredCity}
                                        onChange={(e) => setPreferredCity(e.target.value)}
                                        placeholder="e.g., Hyderabad"
                                    />
                                </div>
                                <label className="form-check">
                                    <input
                                        type="checkbox"
                                        className="form-checkbox"
                                        checked={preferredRemoteOnly}
                                        onChange={(e) => setPreferredRemoteOnly(e.target.checked)}
                                    />
                                    <span>Only remote jobs</span>
                                </label>
                                <div className="action-row">
                                    <button type="submit" className="button primary-button">Save</button>
                                    {locationSaved && <span className="good-text" role="status">Saved</span>}
                                </div>
                            </form>
                        )}
                        {links.length > 0 && (
                            <div className="chip-list" style={{ marginTop: '0.75rem' }}>
                                {links.map((lnk) => <span className="chip" key={lnk}>{lnk}</span>)}
                            </div>
                        )}
                    </article>

                    <article className="surface-card">
                        <div className="job-card__header">
                            <h2>Expected Job Role</h2>
                            <span className="icon-tile"><IconBriefcase size={18} /></span>
                        </div>
                        <p className="expected-role" style={{ marginBottom: '1rem' }}>{expectedRoleText}</p>
                        {!editingRole ? (
                            <div className="action-row">
                                <button
                                    type="button"
                                    className="button secondary-button"
                                    onClick={() => {
                                        setRoleSaved(false);
                                        setEditingRole(true);
                                    }}
                                >
                                    Refine
                                </button>
                                {roleSaved && <span className="good-text" role="status">Saved</span>}
                            </div>
                        ) : (
                            <form onSubmit={handleSaveExpectedRole} className="stack-form">
                                <div className="form-field">
                                    <label htmlFor="dashboard-expected-role">Target job role</label>
                                    <input
                                        id="dashboard-expected-role"
                                        className="form-input"
                                        value={targetRoleInput}
                                        onChange={(e) => setTargetRoleInput(e.target.value)}
                                        placeholder="e.g., Full Stack Developer"
                                    />
                                </div>
                                <div className="chip-list" aria-label="Role suggestions">
                                    {suggestTargetRoles(targetRoleInput).map((suggestion) => (
                                        <button
                                            key={suggestion}
                                            type="button"
                                            className="chip"
                                            style={{ cursor: 'pointer' }}
                                            onClick={() => setTargetRoleInput(suggestion)}
                                        >
                                            {suggestion}
                                        </button>
                                    ))}
                                </div>
                                <div className="action-row">
                                    <button type="submit" className="button primary-button">Save role</button>
                                    <button
                                        type="button"
                                        className="button secondary-button"
                                        onClick={() => setEditingRole(false)}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </form>
                        )}
                    </article>

                    <article className="surface-card">
                        <div className="job-card__header">
                            <h2>Resume Status</h2>
                            <span className="icon-tile"><IconDocument size={18} /></span>
                        </div>
                        <p>{profile ? 'Uploaded' : 'Not uploaded yet'}</p>
                        {extractedDate && (
                            <p className="muted-text" style={{ marginTop: '0.35rem' }}>
                                Last analyzed: {new Date(extractedDate).toLocaleDateString()}
                            </p>
                        )}
                        <div className="action-row" style={{ marginTop: '1rem' }}>
                            <Link className="button secondary-button" to="/onboarding">Re-upload</Link>
                            <Link className="button primary-button" to="/profile">Edit full profile</Link>
                        </div>
                    </article>
                </section>

                <section style={{ marginBottom: '1.5rem' }} aria-label="Application Deadlines">
                    <article className="surface-card">
                        <div className="job-card__header">
                            <h2>Application Deadlines</h2>
                            <span className="icon-tile"><IconClock size={18} /></span>
                        </div>
                        {appliedSummary.closingSoon > 0 ? (
                            <div>
                                <div className="warning-banner" role="alert" style={{ marginBottom: '0.75rem' }}>
                                    <p>
                                        {appliedSummary.closingSoon} applied {appliedSummary.closingSoon === 1 ? 'job closes' : 'jobs close'} within 2 days.
                                    </p>
                                </div>
                                {closingSoonJobs.length > 0 && (
                                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.5rem' }}>
                                        {closingSoonJobs.map((item) => {
                                            const job = typeof item.jobId === 'object' && item.jobId !== null ? item.jobId : {};
                                            const roleTitle = job.role?.title || 'Job';
                                            const companyName = job.company?.name || 'Company';
                                            const daysLeft = Math.max(1, Math.ceil((new Date(item.deadlineAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
                                            return (
                                                <li key={item._id || String(job._id || item.jobId)} className="muted-text">
                                                    Applied to {roleTitle} at {companyName} — closes {new Date(item.deadlineAt).toLocaleDateString()} (in {daysLeft} day(s))
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                                {appliedSummary.pastDeadline > 0 && (
                                    <p className="muted-text" style={{ marginTop: '0.5rem' }}>
                                        {appliedSummary.pastDeadline} applied {appliedSummary.pastDeadline === 1 ? 'job is' : 'jobs are'} past deadline.
                                    </p>
                                )}
                                <div style={{ marginTop: '0.75rem' }}>
                                    <Link className="button secondary-button" to="/applications">View Applied Jobs</Link>
                                </div>
                            </div>
                        ) : appliedSummary.pastDeadline > 0 ? (
                            <div>
                                <p className="muted-text">
                                    {appliedSummary.pastDeadline} applied {appliedSummary.pastDeadline === 1 ? 'job is' : 'jobs are'} past deadline.
                                </p>
                                <div style={{ marginTop: '0.75rem' }}>
                                    <Link className="button secondary-button" to="/applications">View Applied Jobs</Link>
                                </div>
                            </div>
                        ) : (
                            <div>
                                <p className="muted-text" style={{ marginBottom: '0.75rem' }}>
                                    No urgent deadlines. Keep applying!
                                </p>
                                <Link className="button secondary-button" to="/jobs">Browse jobs</Link>
                            </div>
                        )}
                    </article>
                </section>

                <section style={{ marginBottom: '1.5rem' }} aria-label="Quick links">
                    <p className="section-label">WORKSPACE</p>
                    <div className="grid-auto">
                        <Link className="surface-card quick-link-card" to="/jobs" style={{ textDecoration: 'none', color: 'inherit' }}>
                            <div className="badge-row" style={{ marginBottom: '0.5rem' }}>
                                <span className="icon-tile"><IconSearch size={18} /></span>
                                <strong>Jobs</strong>
                            </div>
                            <p className="muted-text">Discover and score matching roles.</p>
                        </Link>
                        <Link className="surface-card quick-link-card" to="/resumes" style={{ textDecoration: 'none', color: 'inherit' }}>
                            <div className="badge-row" style={{ marginBottom: '0.5rem' }}>
                                <span className="icon-tile"><IconDocument size={18} /></span>
                                <strong>My Resumes</strong>
                            </div>
                            <p className="muted-text">Download job-tailored PDF resumes.</p>
                        </Link>
                        <Link className="surface-card quick-link-card" to="/applications" style={{ textDecoration: 'none', color: 'inherit' }}>
                            <div className="badge-row" style={{ marginBottom: '0.5rem' }}>
                                <span className="icon-tile"><IconCheck size={18} /></span>
                                <strong>Applied Jobs</strong>
                            </div>
                            <p className="muted-text">Track deadlines on jobs you applied to.</p>
                        </Link>
                    </div>
                </section>

            </div>
        </main>
    );
}

export default DashboardPage;
