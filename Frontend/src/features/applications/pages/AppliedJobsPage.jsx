import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchScreenshot, listSubmissions } from '../services/applications.api.js';
import SectionHeader from '../../../components/SectionHeader.jsx';
import StatCard from '../../../components/StatCard.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconCheck, IconClock, IconCopy, IconSend, IconWarning, IconX } from '../../../components/icons.jsx';
import {
    ATS_LABELS,
    DETECTION_BLOCKER_LABELS,
    SCREENSHOT_STAGE_LABELS,
    SUBMISSION_STATUS_LABELS,
    getErrorLabel,
    getLabel
} from '../../shared/labels.js';

function getStatusBadgeClass(status) {
    if (status === 'submitted') return 'badge-green';
    if (status === 'awaiting_approval' || status === 'manual_action_required') return 'badge-amber';
    if (status === 'failed') return 'badge-red';
    return '';
}

function formatBlockers(detection) {
    if (!detection) return 'Manual action required';
    if (detection.detail) return detection.detail;
    const active = [];
    if (detection.captcha) active.push(getLabel(DETECTION_BLOCKER_LABELS, 'captcha'));
    if (detection.otp) active.push(getLabel(DETECTION_BLOCKER_LABELS, 'otp'));
    if (detection.loginWall) active.push(getLabel(DETECTION_BLOCKER_LABELS, 'loginWall'));
    if (detection.twoFactor) active.push(getLabel(DETECTION_BLOCKER_LABELS, 'twoFactor'));
    if (detection.antiBot) active.push(getLabel(DETECTION_BLOCKER_LABELS, 'antiBot'));
    return active.length > 0 ? `${active.join(', ')} — please apply manually` : 'Manual action required';
}

function AppliedJobsPage() {
    const [submissions, setSubmissions] = useState([]);
    const [counts, setCounts] = useState(null);
    const [statusFilter, setStatusFilter] = useState('all');
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [activeScreenshot, setActiveScreenshot] = useState(null);

    const loadSubmissions = useCallback(async (pageNum = 1) => {
        setLoading(true);
        setError('');
        try {
            const res = await listSubmissions({ page: pageNum, limit: 20 });
            setSubmissions(res?.submissions || []);
            setCounts(res?.counts || null);
            setPagination(res?.pagination || { page: pageNum, limit: 20, total: 0, totalPages: 1 });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load applications.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadSubmissions(1);
    }, [loadSubmissions]);

    const handleViewScreenshot = async (jobId, stage) => {
        setError('');
        try {
            const blob = await fetchScreenshot(jobId, stage);
            const url = window.URL.createObjectURL(blob);
            setActiveScreenshot({ stage, url });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load screenshot.');
        }
    };

    const closeScreenshotModal = () => {
        if (activeScreenshot?.url) {
            window.URL.revokeObjectURL(activeScreenshot.url);
        }
        setActiveScreenshot(null);
    };

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading applied jobs">
                    <div className="jobs-list">
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                    </div>
                </div>
            </main>
        );
    }

    const totalCount = counts
        ? Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0)
        : 0;

    const filteredSubmissions = statusFilter === 'all'
        ? submissions
        : submissions.filter((sub) => sub.status === statusFilter);

    const toggleFilter = (key) => {
        setStatusFilter((prev) => (prev === key ? 'all' : key));
    };

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="APPLICATIONS"
                    title="Your"
                    accent="applications"
                    subhead="Track every application in one place."
                />

                {error && <p className="error-text" role="alert">{error}</p>}

                {counts && (
                    <section aria-label="Submission summary">
                        {totalCount === 0 ? (
                            <p className="muted-text" style={{ marginBottom: '1rem' }}>No submissions yet</p>
                        ) : (
                            <div className="stat-row">
                                <StatCard
                                    label={`Submitted: ${counts.submitted ?? 0}`}
                                    value={counts.submitted ?? 0}
                                    tone="success"
                                    icon={<IconCheck size={18} />}
                                    active={statusFilter === 'submitted'}
                                    onClick={() => toggleFilter('submitted')}
                                />
                                <StatCard
                                    label={`Awaiting approval: ${counts.awaiting_approval ?? 0}`}
                                    value={counts.awaiting_approval ?? 0}
                                    tone="warning"
                                    icon={<IconClock size={18} />}
                                    active={statusFilter === 'awaiting_approval'}
                                    onClick={() => toggleFilter('awaiting_approval')}
                                />
                                <StatCard
                                    label={`Needs manual action: ${counts.manual_action_required ?? 0}`}
                                    value={counts.manual_action_required ?? 0}
                                    tone="warning"
                                    icon={<IconWarning size={18} />}
                                    active={statusFilter === 'manual_action_required'}
                                    onClick={() => toggleFilter('manual_action_required')}
                                />
                                <StatCard
                                    label={`Failed: ${counts.failed ?? 0}`}
                                    value={counts.failed ?? 0}
                                    tone="danger"
                                    icon={<IconX size={18} />}
                                    active={statusFilter === 'failed'}
                                    onClick={() => toggleFilter('failed')}
                                />
                            </div>
                        )}
                    </section>
                )}

                {submissions.length === 0 ? (
                    <EmptyState
                        icon={<IconSend size={26} />}
                        title="No applications yet"
                        description="Find a job and prepare your first application."
                        ctaLabel="Browse jobs"
                        ctaTo="/jobs"
                    />
                ) : (
                    <section className="jobs-list" aria-label="Application submissions">
                        {filteredSubmissions.map((sub) => {
                            let hostLabel = String(sub.jobId);
                            if (sub.applyUrl) {
                                try {
                                    hostLabel = new URL(sub.applyUrl).hostname;
                                } catch {
                                    hostLabel = sub.applyUrl;
                                }
                            }
                            const avatarLetter = hostLabel.replace(/^www\./, '').charAt(0).toUpperCase() || 'A';

                            return (
                                <article className="surface-card job-card" key={sub._id || `${sub.jobId}-${sub.attemptNumber}`}>
                                    <div className="job-card__header">
                                        <div className="badge-row" style={{ alignItems: 'flex-start' }}>
                                            <span className="company-avatar" aria-hidden="true">{avatarLetter}</span>
                                            <div>
                                                <h2>{hostLabel}</h2>
                                                <p className="muted-text">
                                                    {sub.ats ? `Portal: ${getLabel(ATS_LABELS, sub.ats, 'Standard portal')}` : 'External application'}
                                                </p>
                                                {sub.applyUrl && (
                                                    <a href={sub.applyUrl} target="_blank" rel="noopener noreferrer" className="muted-text">
                                                        {sub.applyUrl}
                                                    </a>
                                                )}
                                            </div>
                                        </div>
                                        <span className={`chip ${getStatusBadgeClass(sub.status)}`}>
                                            {getLabel(SUBMISSION_STATUS_LABELS, sub.status, 'In progress')}
                                        </span>
                                    </div>

                                    {sub.status === 'submitted' && (
                                        <div className="action-row" style={{ margin: '0.5rem 0' }}>
                                            {sub.submission?.confirmationId && (
                                                <span className="chip">
                                                    Confirmation ID: <strong>{sub.submission.confirmationId}</strong>
                                                    <button
                                                        type="button"
                                                        aria-label="Copy confirmation ID"
                                                        onClick={() => navigator.clipboard?.writeText(sub.submission.confirmationId)}
                                                        style={{ background: 'none', border: 'none', color: 'inherit', marginLeft: '6px', cursor: 'pointer' }}
                                                    >
                                                        <IconCopy size={12} />
                                                    </button>
                                                </span>
                                            )}
                                            {sub.submission?.submittedAt && (
                                                <span className="muted-text">
                                                    Submitted: {new Date(sub.submission.submittedAt).toLocaleString()}
                                                </span>
                                            )}
                                            {sub.submission?.confirmationUrl && (
                                                <a href={sub.submission.confirmationUrl} target="_blank" rel="noopener noreferrer">
                                                    View confirmation page
                                                </a>
                                            )}
                                        </div>
                                    )}

                                    {sub.status === 'failed' && sub.error && (
                                        <p className="error-text">
                                            {sub.error.code
                                                ? getErrorLabel(sub.error.code, sub.error.message)
                                                : sub.error.message}
                                        </p>
                                    )}

                                    {sub.status === 'manual_action_required' && (
                                        <div className="warning-banner">
                                            {formatBlockers(sub.detection)}
                                        </div>
                                    )}

                                    {Array.isArray(sub.screenshots) && sub.screenshots.length > 0 && (
                                        <div style={{ marginTop: '0.5rem' }}>
                                            {sub.screenshots.map((shot, idx) => (
                                                <div className="action-row" key={`${shot.stage}-${idx}`} style={{ marginTop: '0.3rem' }}>
                                                    <p className="muted-text">
                                                        Screenshot captured: {getLabel(SCREENSHOT_STAGE_LABELS, shot.stage, 'Captured')} ({shot.capturedAt})
                                                    </p>
                                                    <button
                                                        type="button"
                                                        className="button secondary-button"
                                                        onClick={() => handleViewScreenshot(sub.jobId, shot.stage)}
                                                    >
                                                        View screenshot
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {sub.status === 'awaiting_approval' && (
                                        <div style={{ marginTop: '0.75rem' }}>
                                            <Link className="button primary-button" to={`/applications/${sub.jobId}`}>
                                                Review &amp; Approve
                                            </Link>
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                    </section>
                )}

                {pagination.totalPages > 1 && (
                    <nav className="pagination-row" aria-label="Applications pagination">
                        <button
                            type="button"
                            className="button secondary-button"
                            disabled={pagination.page <= 1}
                            onClick={() => loadSubmissions(pagination.page - 1)}
                        >
                            Previous
                        </button>
                        <span className="muted-text">
                            Page {pagination.page} of {pagination.totalPages}
                        </span>
                        <button
                            type="button"
                            className="button secondary-button"
                            disabled={pagination.page >= pagination.totalPages}
                            onClick={() => loadSubmissions(pagination.page + 1)}
                        >
                            Next
                        </button>
                    </nav>
                )}

                {activeScreenshot && (
                    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Screenshot preview">
                        <div className="surface-card modal-card" style={{ width: 'min(100%, 720px)' }}>
                            <div className="job-card__header">
                                <h2>Screenshot: {getLabel(SCREENSHOT_STAGE_LABELS, activeScreenshot.stage, activeScreenshot.stage)}</h2>
                                <button
                                    type="button"
                                    className="button secondary-button"
                                    onClick={closeScreenshotModal}
                                >
                                    Close
                                </button>
                            </div>
                            <img
                                src={activeScreenshot.url}
                                alt={`Screenshot ${activeScreenshot.stage}`}
                                style={{ width: '100%', borderRadius: '0.5rem', marginTop: '0.75rem' }}
                            />
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
}

export default AppliedJobsPage;
