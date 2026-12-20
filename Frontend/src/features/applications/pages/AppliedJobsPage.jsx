import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    getAppliedSummary,
    listAppliedJobs,
    removeAppliedJob
} from '../services/appliedJobs.api.js';
import SectionHeader from '../../../components/SectionHeader.jsx';
import StatCard from '../../../components/StatCard.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import {
    IconBriefcase,
    IconCheck,
    IconClock,
    IconExternalLink,
    IconTrash,
    IconWarning
} from '../../../components/icons.jsx';
import { APPLIED_JOB_LABELS, getLabel } from '../../shared/labels.js';

const CLOSING_SOON_MS = 48 * 60 * 60 * 1000;

function getDeadlineStatus(deadlineAt) {
    if (!deadlineAt) return 'none';
    const deadlineMs = new Date(deadlineAt).getTime();
    if (Number.isNaN(deadlineMs)) return 'none';
    const diff = deadlineMs - Date.now();
    if (diff <= 0) return 'expired';
    if (diff < CLOSING_SOON_MS) return 'closing_soon';
    return 'open';
}

function AppliedJobsPage() {
    const [items, setItems] = useState([]);
    const [summary, setSummary] = useState({ total: 0, closingSoon: 0, pastDeadline: 0 });
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [bucketFilter, setBucketFilter] = useState('all');
    const [loading, setLoading] = useState(true);
    const [removingId, setRemovingId] = useState('');
    const [error, setError] = useState('');

    const loadData = useCallback(async (pageNum = 1) => {
        setLoading(true);
        setError('');
        try {
            const [listRes, summaryRes] = await Promise.all([
                listAppliedJobs({ page: pageNum, limit: 20, sort: 'deadline_asc' }),
                getAppliedSummary().catch(() => ({ total: 0, closingSoon: 0, pastDeadline: 0 }))
            ]);
            setItems(listRes?.items || []);
            setPagination(listRes?.pagination || { page: pageNum, limit: 20, total: 0, totalPages: 1 });
            setSummary({
                total: summaryRes?.total ?? 0,
                closingSoon: summaryRes?.closingSoon ?? 0,
                pastDeadline: summaryRes?.pastDeadline ?? 0
            });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load applied jobs.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData(1);
    }, [loadData]);

    const visibleItems = useMemo(() => {
        if (bucketFilter === 'all') return items;
        return items.filter((item) => {
            const status = getDeadlineStatus(item.deadlineAt);
            if (bucketFilter === 'closingSoon') return status === 'closing_soon';
            if (bucketFilter === 'pastDeadline') return status === 'expired';
            return true;
        });
    }, [items, bucketFilter]);

    const handleRemove = async (jobId) => {
        const id = String(jobId);
        setRemovingId(id);
        setError('');
        try {
            await removeAppliedJob(id);
            await loadData(pagination.page || 1);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not remove applied job.');
        } finally {
            setRemovingId('');
        }
    };

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading applied jobs">
                    <div className="jobs-list">
                        <SkeletonCard lines={2} />
                        <SkeletonCard lines={2} />
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="APPLIED JOBS"
                    title="Your applied"
                    accent="jobs"
                    subhead="Jobs you marked as applied."
                />

                <section className="stat-row" aria-label="Applied jobs summary">
                    <StatCard
                        label="Total applied"
                        value={summary.total}
                        tone="default"
                        icon={<IconCheck size={18} />}
                        active={bucketFilter === 'all'}
                        onClick={() => setBucketFilter('all')}
                    />
                    <StatCard
                        label="Closing in <2 days"
                        value={summary.closingSoon}
                        tone="warning"
                        icon={<IconClock size={18} />}
                        active={bucketFilter === 'closingSoon'}
                        onClick={() => setBucketFilter((prev) => (prev === 'closingSoon' ? 'all' : 'closingSoon'))}
                    />
                    <StatCard
                        label="Past deadline"
                        value={summary.pastDeadline}
                        tone="danger"
                        icon={<IconWarning size={18} />}
                        active={bucketFilter === 'pastDeadline'}
                        onClick={() => setBucketFilter((prev) => (prev === 'pastDeadline' ? 'all' : 'pastDeadline'))}
                    />
                </section>

                {error && <p className="error-text" role="alert">{error}</p>}

                {items.length === 0 ? (
                    <EmptyState
                        icon={<IconBriefcase size={26} />}
                        title="No applied jobs yet"
                        description="No applied jobs yet. Go to Jobs and click 'Mark as Applied' on a job you submitted."
                        ctaLabel="Browse jobs"
                        ctaTo="/jobs"
                    />
                ) : visibleItems.length === 0 ? (
                    <div className="surface-card" role="status">
                        <p>No applied jobs match the selected filter.</p>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => setBucketFilter('all')}
                        >
                            Show all
                        </button>
                    </div>
                ) : (
                    <section className="jobs-list" aria-label="Applied jobs list">
                        {visibleItems.map((item) => {
                            const job = typeof item.jobId === 'object' && item.jobId !== null ? item.jobId : {};
                            const rawJobId = String(job._id || item.jobId);
                            const title = job.role?.title || 'Job application';
                            const company = job.company?.name || 'Company';
                            const locText = [job.location?.city, job.location?.region, job.location?.country]
                                .filter(Boolean)
                                .join(', ');
                            const source = item.source || job.source?.name || '';
                            const applyUrl = item.applyUrl || job.applyUrl || '';
                            const deadlineStatus = getDeadlineStatus(item.deadlineAt);

                            let deadlineBadge = null;
                            if (deadlineStatus === 'closing_soon') {
                                deadlineBadge = (
                                    <span className="chip badge-red">
                                        {getLabel(APPLIED_JOB_LABELS, 'closing_soon', 'Closing soon')}
                                    </span>
                                );
                            } else if (deadlineStatus === 'expired') {
                                deadlineBadge = (
                                    <span className="chip muted-text">
                                        {getLabel(APPLIED_JOB_LABELS, 'expired', 'Expired')}
                                    </span>
                                );
                            } else if (item.deadlineAt) {
                                deadlineBadge = (
                                    <span className="chip">
                                        {getLabel(APPLIED_JOB_LABELS, 'open', 'Open')}
                                    </span>
                                );
                            }

                            return (
                                <article className="surface-card job-card" key={item._id || rawJobId}>
                                    <div className="job-card__header">
                                        <div>
                                            <h2>{title}</h2>
                                            <p className="muted-text">
                                                {company}
                                                {locText ? ` · ${locText}` : ''}
                                                {source ? ` · ${source}` : ''}
                                            </p>
                                            <p className="muted-text">
                                                {item.appliedAt
                                                    ? `Applied on ${new Date(item.appliedAt).toLocaleDateString()}`
                                                    : ''}
                                                {item.deadlineAt
                                                    ? ` · Deadline: ${new Date(item.deadlineAt).toLocaleDateString()}`
                                                    : ''}
                                            </p>
                                        </div>
                                        <div className="badge-row">
                                            {deadlineBadge}
                                        </div>
                                    </div>
                                    <div className="action-row">
                                        {applyUrl && (
                                            <a
                                                className="button secondary-button"
                                                href={applyUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                Open job <IconExternalLink size={14} />
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            className="button secondary-button"
                                            disabled={removingId === rawJobId}
                                            onClick={() => handleRemove(rawJobId)}
                                        >
                                            <IconTrash size={14} />{' '}
                                            {removingId === rawJobId ? 'Removing...' : 'Remove from applied'}
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </section>
                )}

                {pagination.totalPages > 1 && (
                    <nav className="pagination-row" aria-label="Applied jobs pagination">
                        <button
                            type="button"
                            className="button secondary-button"
                            disabled={pagination.page <= 1}
                            onClick={() => loadData(pagination.page - 1)}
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
                            onClick={() => loadData(pagination.page + 1)}
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </main>
    );
}

export default AppliedJobsPage;
