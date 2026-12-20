import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { listWorkflows } from '../services/workflow.api.js';
import { WORKFLOW_STATUS_LABELS, WORKFLOW_STEP_LABELS, getLabel } from '../../shared/labels.js';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconArrowRight, IconCopy, IconPlay } from '../../../components/icons.jsx';

const MINI_STEPS = [
    'resume_intelligence',
    'job_discovery',
    'job_matching',
    'resume_optimization',
    'application_preparation',
    'human_approval',
    'completed'
];

function WorkflowListPage() {
    const [workflows, setWorkflows] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const loadWorkflows = useCallback(async (pageNum = 1) => {
        setLoading(true);
        setError('');
        try {
            const res = await listWorkflows({ page: pageNum, limit: 20 });
            setWorkflows(res?.workflows || []);
            setPagination(res?.pagination || { page: pageNum, limit: 20, total: 0, totalPages: 1 });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load workflows.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadWorkflows(1);
    }, [loadWorkflows]);

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading workflows">
                    <div className="jobs-list">
                        <SkeletonCard lines={2} />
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
                    eyebrow="WORKFLOWS"
                    title="Workflow"
                    accent="runs"
                    subhead="Track resume analysis, job matching, and application preparation."
                />

                {error && <p className="error-text" role="alert">{error}</p>}

                {workflows.length === 0 ? (
                    <EmptyState
                        icon={<IconPlay size={26} />}
                        title="No workflow runs yet"
                        description="Start a workflow from a job's review page."
                        ctaLabel="Browse jobs"
                        ctaTo="/jobs"
                    />
                ) : (
                    <section className="jobs-list" aria-label="Workflow runs">
                        {workflows.map((wf) => {
                            const currentIdx = MINI_STEPS.indexOf(wf.currentStep);
                            return (
                                <article className="surface-card job-card" key={wf.threadId}>
                                    <div className="job-card__header">
                                        <div>
                                            <div className="action-row">
                                                <h2>Thread {String(wf.threadId).slice(0, 8)}</h2>
                                                <button
                                                    type="button"
                                                    className="button secondary-button"
                                                    aria-label="Copy thread ID"
                                                    onClick={() => navigator.clipboard?.writeText(wf.threadId)}
                                                >
                                                    <IconCopy size={13} /> Copy ID
                                                </button>
                                            </div>
                                            <p className="muted-text" style={{ marginTop: '0.3rem' }}>
                                                {wf.jobId ? `Job: ${wf.jobId}` : 'General run'}
                                                {wf.updatedAt ? ` · Updated: ${new Date(wf.updatedAt).toLocaleString()}` : ''}
                                            </p>
                                        </div>

                                        <div>
                                            <div className="mini-timeline" aria-hidden="true" style={{ marginBottom: '0.45rem' }}>
                                                {MINI_STEPS.map((st, idx) => (
                                                    <span
                                                        key={st}
                                                        className={`mini-timeline__dot${
                                                            idx < currentIdx ? ' is-done' : idx === currentIdx ? ' is-current' : ''
                                                        }`}
                                                    />
                                                ))}
                                            </div>
                                            <div className="badge-row">
                                                <span className="chip">{getLabel(WORKFLOW_STEP_LABELS, wf.currentStep, 'In progress')}</span>
                                                <span className="chip">{getLabel(WORKFLOW_STATUS_LABELS, wf.status, 'Running')}</span>
                                            </div>
                                        </div>

                                        <Link className="button primary-button" to={`/workflow/${wf.threadId}`}>
                                            View <IconArrowRight size={14} />
                                        </Link>
                                    </div>
                                </article>
                            );
                        })}
                    </section>
                )}

                {pagination.totalPages > 1 && (
                    <nav className="pagination-row" aria-label="Workflows pagination">
                        <button
                            type="button"
                            className="button secondary-button"
                            disabled={pagination.page <= 1}
                            onClick={() => loadWorkflows(pagination.page - 1)}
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
                            onClick={() => loadWorkflows(pagination.page + 1)}
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </main>
    );
}

export default WorkflowListPage;
