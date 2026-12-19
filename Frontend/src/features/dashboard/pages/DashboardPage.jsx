import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getCandidateProfile, getSubmissionCounts } from '../services/dashboard.api.js';
import StatusStrip from '../../../components/StatusStrip.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import {
    IconArrowRight,
    IconBriefcase,
    IconCheck,
    IconDocument,
    IconPlay,
    IconSearch,
    IconSend,
    IconUser
} from '../../../components/icons.jsx';

/**
 * Derives expected job role deterministically in the frontend from
 * CandidateProfile.experience and top technical skills.
 */
export function deriveExpectedRole(profile) {
    if (!profile) return 'Based on your profile';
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

function getInitials(name) {
    const parts = String(name || 'C').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

function DashboardPage() {
    const [profile, setProfile] = useState(null);
    const [counts, setCounts] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        Promise.all([
            getCandidateProfile(),
            getSubmissionCounts().catch(() => ({ counts: null }))
        ])
            .then(([profileRes, subRes]) => {
                if (!active) return;
                setProfile(profileRes?.data?.candidateProfile || null);
                setCounts(subRes?.counts || null);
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

    const awaitingApproval = counts?.awaiting_approval ?? 0;
    const manualAction = counts?.manual_action_required ?? 0;
    const submitted = counts?.submitted ?? 0;
    const hasActions = awaitingApproval > 0 || manualAction > 0 || submitted > 0;

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <StatusStrip
                    hasProfile={Boolean(profile)}
                    pendingApprovals={awaitingApproval}
                />

                <SectionHeader
                    eyebrow="WORKSPACE DASHBOARD"
                    title="Welcome back,"
                    accent={p.fullName || 'Candidate'}
                    subhead="Here's what's happening with your applications."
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
                        </dl>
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
                        <Link className="button secondary-button" to="/onboarding">Refine</Link>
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
                        <div style={{ marginTop: '1rem' }}>
                            <Link className="button secondary-button" to="/onboarding">Re-upload</Link>
                        </div>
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
                                <span className="icon-tile"><IconSend size={18} /></span>
                                <strong>Applied Jobs</strong>
                            </div>
                            <p className="muted-text">{submitted} submitted · {awaitingApproval} awaiting approval.</p>
                        </Link>
                        <Link className="surface-card quick-link-card" to="/workflow" style={{ textDecoration: 'none', color: 'inherit' }}>
                            <div className="badge-row" style={{ marginBottom: '0.5rem' }}>
                                <span className="icon-tile"><IconPlay size={18} /></span>
                                <strong>Workflow</strong>
                            </div>
                            <p className="muted-text">Inspect automation runs step by step.</p>
                        </Link>
                    </div>
                </section>

                <section aria-label="Pending actions">
                    <p className="section-label">PENDING ACTIONS</p>
                    {hasActions ? (
                        <article className="surface-card">
                            <ul className="action-summary" style={{ listStyle: 'none', display: 'grid', gap: '0.65rem' }}>
                                {awaitingApproval > 0 && (
                                    <li className="job-card__header" style={{ marginBottom: 0 }}>
                                        <span>{awaitingApproval} applications awaiting your approval</span>
                                        <Link className="button secondary-button" to="/applications">
                                            Review <IconArrowRight size={14} />
                                        </Link>
                                    </li>
                                )}
                                {manualAction > 0 && (
                                    <li className="job-card__header" style={{ marginBottom: 0 }}>
                                        <span>{manualAction} applications need manual action</span>
                                        <Link className="button secondary-button" to="/applications">
                                            Review <IconArrowRight size={14} />
                                        </Link>
                                    </li>
                                )}
                                {submitted > 0 && (
                                    <li className="job-card__header" style={{ marginBottom: 0 }}>
                                        <span>{submitted} submitted applications</span>
                                        <Link className="button secondary-button" to="/applications">
                                            View <IconArrowRight size={14} />
                                        </Link>
                                    </li>
                                )}
                            </ul>
                        </article>
                    ) : (
                        <EmptyState
                            icon={<IconCheck size={24} />}
                            title="Nothing pending"
                            description="Ready to apply to new jobs? Discover and score opportunities tailored to your profile."
                            ctaLabel="Browse jobs"
                            ctaTo="/jobs"
                        />
                    )}
                </section>
            </div>
        </main>
    );
}

export default DashboardPage;
