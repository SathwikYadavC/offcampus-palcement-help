import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
    cancelWorkflow,
    getWorkflow,
    resumeWorkflow
} from '../services/workflow.api.js';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import StepTimeline from '../../../components/StepTimeline.jsx';
import { IconArrowLeft, IconBriefcase, IconDocument, IconUser } from '../../../components/icons.jsx';
import {
    STEP_EXECUTION_STATUS_LABELS,
    WORKFLOW_STEP_LABELS,
    getErrorLabel,
    getLabel
} from '../../shared/labels.js';

function mapStepStatus(rawStatus) {
    if (rawStatus === 'succeeded') return 'done';
    if (rawStatus === 'failed') return 'error';
    if (rawStatus === 'running') return 'current';
    return 'pending';
}

function WorkflowDetailPage() {
    const { threadId } = useParams();
    const [state, setState] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [answers, setAnswers] = useState({});

    const loadWorkflow = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await getWorkflow(threadId);
            setState(res?.state || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load workflow.');
        } finally {
            setLoading(false);
        }
    }, [threadId]);

    useEffect(() => {
        loadWorkflow();
    }, [loadWorkflow]);

    const handleResume = async (body) => {
        setBusy(true);
        setError('');
        try {
            const res = await resumeWorkflow(threadId, body);
            setState(res?.state || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not resume workflow.');
        } finally {
            setBusy(false);
        }
    };

    const handleCancel = async () => {
        if (!window.confirm('Cancel this workflow?')) return;
        setBusy(true);
        setError('');
        try {
            const res = await cancelWorkflow(threadId);
            setState(res?.state || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not cancel workflow.');
        } finally {
            setBusy(false);
        }
    };

    const handleSubmitAnswers = async (event) => {
        event.preventDefault();
        const payload = (state?.pendingUserInput || []).map((q) => ({
            questionId: q.questionId,
            answer: (answers[q.questionId] || '').trim()
        })).filter((a) => a.answer);
        await handleResume({ answers: payload });
    };

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading workflow state">
                    <div className="jobs-list">
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={2} />
                    </div>
                </div>
            </main>
        );
    }

    if (!state) {
        return (
            <main className="applymate-page">
                <div className="page-shell">
                    <Link to="/workflow"><IconArrowLeft size={14} /> Back to Workflows</Link>
                    <p className="error-text" role="alert">{error || 'Workflow not found.'}</p>
                </div>
            </main>
        );
    }

    const artifacts = state.artifacts || {};
    const timelineSteps = (state.steps || []).map((s) => ({
        label: getLabel(WORKFLOW_STEP_LABELS, s.step, 'Step'),
        status: mapStepStatus(s.status),
        meta: getLabel(STEP_EXECUTION_STATUS_LABELS, s.status, 'Pending'),
        error: s.error
    }));

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <nav className="action-row" style={{ marginBottom: '1rem' }}>
                    <Link to="/workflow"><IconArrowLeft size={14} /> Back to Workflows</Link>
                </nav>

                <SectionHeader
                    eyebrow={`WORKFLOW · ${String(threadId).slice(0, 8)}`}
                    title={`Run ${String(threadId).slice(0, 8)}`}
                    accent={getLabel(WORKFLOW_STEP_LABELS, state.currentStep, 'In progress')}
                    subhead={`Current stage: ${getLabel(WORKFLOW_STEP_LABELS, state.currentStep, 'In progress')}`}
                />

                {error && <p className="error-text" role="alert">{error}</p>}

                {state.error && (
                    <section className="surface-card gate-card--primary" style={{ marginBottom: '1rem' }}>
                        <h2>Workflow Error</h2>
                        <p className="error-text">
                            [{getLabel(WORKFLOW_STEP_LABELS, state.error.step, 'Workflow')}]{' '}
                            {state.error.code ? getErrorLabel(state.error.code, state.error.message) : state.error.message}
                        </p>
                    </section>
                )}

                {state.currentStep === 'user_input' && (state.pendingUserInput?.length || 0) > 0 && (
                    <section className="surface-card" style={{ marginBottom: '1rem' }}>
                        <h2>Pending User Input</h2>
                        <form onSubmit={handleSubmitAnswers} className="stack-form">
                            {state.pendingUserInput.map((q) => (
                                <div className="form-field" key={q.questionId}>
                                    <label htmlFor={`wf-${q.questionId}`}>{q.question}</label>
                                    <input
                                        id={`wf-${q.questionId}`}
                                        type="text"
                                        value={answers[q.questionId] ?? ''}
                                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.questionId]: e.target.value }))}
                                    />
                                </div>
                            ))}
                            <button type="submit" className="button primary-button" disabled={busy}>
                                Submit answers
                            </button>
                        </form>
                    </section>
                )}

                {state.currentStep === 'human_approval' && (
                    <section className="surface-card gate-card--primary" style={{ marginBottom: '1rem' }}>
                        <h2>Gate 1 — Human Approval Required</h2>
                        <div className="action-row" style={{ marginTop: '0.75rem' }}>
                            <button
                                type="button"
                                className="button primary-button"
                                onClick={() => handleResume({ approvalDecision: 'approved' })}
                                disabled={busy}
                            >
                                Approve
                            </button>
                            <button
                                type="button"
                                className="button secondary-button"
                                onClick={() => handleResume({ approvalDecision: 'rejected' })}
                                disabled={busy}
                            >
                                Reject
                            </button>
                        </div>
                    </section>
                )}

                {state.currentStep === 'submission_approval' && (
                    <section className="surface-card gate-card--amber" style={{ marginBottom: '1rem' }}>
                        <h2>Gate 2 — Submission Approval Required</h2>
                        <div className="action-row" style={{ marginTop: '0.75rem' }}>
                            <button
                                type="button"
                                className="button primary-button"
                                onClick={() => handleResume({ submissionDecision: 'submit' })}
                                disabled={busy}
                            >
                                Submit
                            </button>
                            <button
                                type="button"
                                className="button secondary-button"
                                onClick={() => handleResume({ submissionDecision: 'abort' })}
                                disabled={busy}
                            >
                                Abort
                            </button>
                        </div>
                    </section>
                )}

                <section className="surface-card" style={{ marginBottom: '1rem' }}>
                    <p className="section-label">TIMELINE</p>
                    <h2>Execution Steps</h2>
                    {timelineSteps.length === 0 ? (
                        <p className="muted-text" style={{ marginTop: '0.5rem' }}>No step history recorded yet.</p>
                    ) : (
                        <div style={{ marginTop: '1rem' }}>
                            <StepTimeline steps={timelineSteps} orientation="vertical" />
                        </div>
                    )}
                </section>

                <section className="surface-card" style={{ marginBottom: '1rem' }}>
                    <p className="section-label">ARTIFACTS</p>
                    <h2>Artifacts &amp; Decisions</h2>
                    <div className="quick-links">
                        {artifacts.candidateProfileId && (
                            <Link className="quick-link-card badge-row" to="/dashboard">
                                <IconUser size={15} /> Profile
                            </Link>
                        )}
                        {artifacts.jobMatchId && state.jobId && (
                            <Link className="quick-link-card badge-row" to={`/applications/${state.jobId}`}>
                                <IconBriefcase size={15} /> Job Match
                            </Link>
                        )}
                        {artifacts.tailoredResumeId && (
                            <Link className="quick-link-card badge-row" to="/resumes">
                                <IconDocument size={15} /> Tailored Resume
                            </Link>
                        )}
                        {artifacts.applicationDraftId && state.jobId && (
                            <Link className="quick-link-card badge-row" to={`/applications/${state.jobId}`}>
                                <IconDocument size={15} /> Application Draft
                            </Link>
                        )}
                    </div>
                    {state.approvalDecision && (
                        <p className="muted-text" style={{ marginTop: '0.75rem' }}>
                            Approval decision: {state.approvalDecision === 'approved' ? 'Approved' : 'Rejected'}
                            {state.approvalNotes ? ` — ${state.approvalNotes}` : ''}
                        </p>
                    )}
                </section>

                <div className="action-row">
                    <button
                        type="button"
                        className="button secondary-button"
                        onClick={handleCancel}
                        disabled={busy}
                    >
                        Cancel Workflow
                    </button>
                </div>
            </div>
        </main>
    );
}

export default WorkflowDetailPage;
