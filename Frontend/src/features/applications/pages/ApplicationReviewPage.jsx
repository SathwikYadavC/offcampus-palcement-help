import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
    generateApplicationDraft,
    getApplicationDraft,
    getSubmission,
    prepareSubmission,
    submitApproved,
    updateAnswer,
    updateField
} from '../services/applications.api.js';
import {
    listWorkflows,
    resumeWorkflow,
    startWorkflow
} from '../../workflow/services/workflow.api.js';
import TypedConfirmDialog from '../components/TypedConfirmDialog.jsx';
import ProgressCard from '../../../components/ProgressCard.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import { IconArrowLeft } from '../../../components/icons.jsx';
import {
    ANSWER_SOURCE_LABELS,
    DRAFT_STATUS_LABELS,
    FORM_FIELD_SOURCE_LABELS,
    QUESTION_STATUS_LABELS,
    getErrorLabel,
    getLabel
} from '../../shared/labels.js';

function ApplicationReviewPage() {
    const { jobId } = useParams();
    const navigate = useNavigate();

    // Security invariant: approvalToken lives only in this local ref, never in storage/context/URL/logs.
    const approvalTokenRef = useRef(null);

    const [draft, setDraft] = useState(null);
    const [submission, setSubmission] = useState(null);
    const [workflowThreadId, setWorkflowThreadId] = useState(null);
    const [workflowStep, setWorkflowStep] = useState(null);

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const [answerEdits, setAnswerEdits] = useState({});
    const [fieldEdits, setFieldEdits] = useState({});
    const [rejectNotes, setRejectNotes] = useState('');
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [submissionPhase, setSubmissionPhase] = useState('');

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const draftRes = await getApplicationDraft(jobId).catch((err) => {
                if (err.response?.status === 404) return null;
                throw err;
            });
            setDraft(draftRes?.draft || null);

            const subRes = await getSubmission(jobId).catch((err) => {
                if (err.response?.status === 404) return null;
                throw err;
            });
            setSubmission(subRes?.submission || null);

            const wfRes = await listWorkflows({ limit: 50 }).catch(() => ({ workflows: [] }));
            const matchingRuns = (wfRes?.workflows || []).filter((w) => String(w.jobId) === String(jobId));
            const approvalRun = matchingRuns.find((w) => w.currentStep === 'human_approval') || matchingRuns[0];
            if (approvalRun) {
                setWorkflowThreadId(approvalRun.threadId);
                setWorkflowStep(approvalRun.currentStep);
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load application review.');
        } finally {
            setLoading(false);
        }
    }, [jobId]);

    useEffect(() => {
        loadAll();
        return () => {
            approvalTokenRef.current = null;
        };
    }, [loadAll]);

    const handleGenerateDraft = async () => {
        setBusy(true);
        setError('');
        try {
            await generateApplicationDraft(jobId);
            await loadAll();
        } catch (err) {
            setError(err.response?.data?.message || 'Could not generate application draft.');
        } finally {
            setBusy(false);
        }
    };

    const handleSaveAnswer = async (questionId) => {
        const answer = (answerEdits[questionId] || '').trim();
        if (!answer) return;
        setBusy(true);
        setError('');
        try {
            const res = await updateAnswer(jobId, questionId, answer);
            setDraft(res?.draft || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save answer.');
        } finally {
            setBusy(false);
        }
    };

    const handleSubmitPendingAnswers = async (event) => {
        event.preventDefault();
        const pending = (draft?.questions || []).filter((q) => q.status === 'requires_user_input');
        setBusy(true);
        setError('');
        try {
            for (const q of pending) {
                const ans = (answerEdits[q.id] || '').trim();
                if (ans) {
                    await updateAnswer(jobId, q.id, ans);
                }
            }
            await loadAll();
        } catch (err) {
            setError(err.response?.data?.message || 'Could not submit answers.');
        } finally {
            setBusy(false);
        }
    };

    const handleSaveField = async (field) => {
        const value = (fieldEdits[field] || '').trim();
        if (!value) return;
        setBusy(true);
        setError('');
        try {
            const res = await updateField(jobId, field, value);
            setDraft(res?.draft || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save field value.');
        } finally {
            setBusy(false);
        }
    };

    const handleGate1Decision = async (approvalDecision) => {
        setBusy(true);
        setError('');
        try {
            let threadId = workflowStep === 'human_approval' ? workflowThreadId : null;
            if (!threadId) {
                const wfRes = await listWorkflows({ limit: 50 }).catch(() => ({ workflows: [] }));
                const found = (wfRes?.workflows || []).find(
                    (w) => String(w.jobId) === String(jobId) && w.currentStep === 'human_approval'
                );
                threadId = found?.threadId || null;
            }

            if (threadId) {
                await resumeWorkflow(threadId, {
                    approvalDecision,
                    ...(approvalDecision === 'rejected' && rejectNotes ? { approvalNotes: rejectNotes } : {})
                });
            } else if (approvalDecision === 'approved') {
                await startWorkflow({ jobId });
            }

            if (approvalDecision === 'rejected') {
                setNotice('Application rejected — you can edit the draft and re-approve later.');
                navigate('/applications');
                return;
            }

            await loadAll();
        } catch (err) {
            setError(err.response?.data?.message || 'Could not process Gate 1 decision.');
        } finally {
            setBusy(false);
        }
    };

    const handleGate2Confirm = async () => {
        setBusy(true);
        setShowConfirmModal(false);
        setSubmissionPhase('preparing');
        setError('');
        try {
            const prepRes = await prepareSubmission(jobId);
            if (prepRes?.status === 'manual_action_required') {
                setSubmission(prepRes.submission || { status: 'manual_action_required' });
                setError(getErrorLabel('MANUAL_ACTION_REQUIRED'));
                return;
            }

            if (prepRes?.status !== 'awaiting_approval' || !prepRes?.approvalToken) {
                setError('Form preparation did not return an approval state.');
                return;
            }

            setSubmissionPhase('submitting');
            approvalTokenRef.current = prepRes.approvalToken;
            const submitRes = await submitApproved(jobId, approvalTokenRef.current);
            setSubmission(submitRes?.submission || { status: submitRes?.status });

            if (submitRes?.status === 'submitted') {
                const confId = submitRes?.submission?.submission?.confirmationId || 'Confirmed';
                setNotice(`Submitted successfully — confirmation: ${confId}`);
                navigate('/applications');
            }
        } catch (err) {
            const code = err.response?.data?.code;
            setError(code ? getErrorLabel(code) : (err.response?.data?.message || 'Submission failed. Please verify on the company site.'));
        } finally {
            approvalTokenRef.current = null;
            setSubmissionPhase('');
            setBusy(false);
        }
    };

    const handleGate2Abort = async () => {
        setBusy(true);
        setError('');
        try {
            if (workflowThreadId) {
                await resumeWorkflow(workflowThreadId, { submissionDecision: 'abort' });
            }
            navigate('/applications');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not abort submission.');
        } finally {
            setBusy(false);
        }
    };

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading application review">
                    <div className="review-split">
                        <SkeletonCard lines={4} />
                        <SkeletonCard lines={3} />
                    </div>
                </div>
            </main>
        );
    }

    if (!draft) {
        return (
            <main className="applymate-page">
                <div className="page-shell">
                    <nav style={{ marginBottom: '1rem' }}>
                        <Link to="/jobs"><IconArrowLeft size={14} /> Back to Jobs</Link>
                    </nav>
                    <section className="surface-card">
                        <h1>No application draft yet</h1>
                        <p className="muted-text" style={{ margin: '0.75rem 0 1.25rem' }}>
                            Generate an application draft for this job to review the cover letter, questions, and form mapping.
                        </p>
                        {error && <p className="error-text" role="alert">{error}</p>}
                        <button
                            type="button"
                            className="button primary-button"
                            onClick={handleGenerateDraft}
                            disabled={busy}
                        >
                            {busy ? 'Generating draft...' : 'Generate draft'}
                        </button>
                    </section>
                </div>
            </main>
        );
    }

    const pendingQuestions = (draft.questions || []).filter((q) => q.status === 'requires_user_input');
    const subStatus = submission?.status;

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <nav className="action-row" style={{ marginBottom: '1rem' }}>
                    <Link to="/jobs"><IconArrowLeft size={14} /> Back to Jobs</Link>
                    <Link to="/applications">Back to applications</Link>
                </nav>

                <SectionHeader
                    eyebrow={`APPLICATION REVIEW · ${getLabel(DRAFT_STATUS_LABELS, draft.status, 'In review')}`}
                    title={draft.targetRole?.title || 'Application Review'}
                    accent={draft.targetRole?.company ? `@ ${draft.targetRole.company}` : ''}
                    subhead="Review the draft, answer any pending questions, then approve."
                />

                {error && <p className="error-text" role="alert">{error}</p>}
                {notice && <div className="surface-card" role="status" style={{ marginBottom: '1rem' }}>{notice}</div>}

                <div className="review-split">
                    <div className="jobs-list">
                        {/* Cover Letter */}
                        <section className="surface-card">
                            <p className="section-label">COVER LETTER</p>
                            <h2>Cover Letter ({draft.coverLetter?.wordCount ?? 0} words)</h2>
                            <p style={{ marginTop: '0.75rem' }}>{draft.coverLetter?.greeting}</p>
                            {(draft.coverLetter?.body || []).map((para, idx) => (
                                <p key={idx} style={{ marginTop: '0.6rem', lineHeight: 1.55 }}>{para}</p>
                            ))}
                            <p style={{ marginTop: '0.75rem' }}>{draft.coverLetter?.closing}</p>
                            <p>{draft.coverLetter?.signature}</p>

                            {((draft.coverLetter?.groundingNotes?.length || 0) > 0 || (draft.coverLetter?.removedContent?.length || 0) > 0) && (
                                <details style={{ marginTop: '1rem' }}>
                                    <summary className="muted-text">Why this letter (grounding audit)</summary>
                                    {(draft.coverLetter?.groundingNotes || []).map((note, idx) => (
                                        <p className="muted-text" key={`g-${idx}`}>✓ {note}</p>
                                    ))}
                                    {(draft.coverLetter?.removedContent || []).map((rem, idx) => (
                                        <p className="muted-text" key={`r-${idx}`}>✕ {rem}</p>
                                    ))}
                                </details>
                            )}
                        </section>

                        {/* Questions */}
                        <section className="surface-card">
                            <p className="section-label">SCREENING QUESTIONS</p>
                            <h2>Application Questions ({draft.questions?.length ?? 0})</h2>
                            {(draft.questions || []).map((q) => (
                                <div key={q.id} style={{ borderTop: '1px solid #2b3340', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                                    <div className="badge-row" style={{ marginBottom: '0.4rem' }}>
                                        <strong>{q.question}</strong>
                                        <span className="chip">{q.category}</span>
                                        <span className="chip">{getLabel(QUESTION_STATUS_LABELS, q.status, 'Pending')}</span>
                                        {q.answerSource && (
                                            <span className="chip">{getLabel(ANSWER_SOURCE_LABELS, q.answerSource, 'Auto-filled')}</span>
                                        )}
                                    </div>
                                    {q.status === 'answered' ? (
                                        <p className="muted-text">{q.answer}</p>
                                    ) : q.status === 'requires_user_input' ? (
                                        <div className="action-row">
                                            <textarea
                                                rows={2}
                                                value={answerEdits[q.id] ?? ''}
                                                onChange={(e) => setAnswerEdits((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                                placeholder={q.userGuidance || 'Enter answer...'}
                                                style={{ flex: 1 }}
                                            />
                                            <button
                                                type="button"
                                                className="button secondary-button"
                                                onClick={() => handleSaveAnswer(q.id)}
                                                disabled={busy}
                                            >
                                                Save
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            ))}
                        </section>

                        {/* Form Field Mapping */}
                        <section className="surface-card">
                            <p className="section-label">FORM MAPPING</p>
                            <h2>Form Field Mapping</h2>
                            {(draft.formFieldMapping || []).map((field) => (
                                <div key={field.field} style={{ borderTop: '1px solid #2b3340', paddingTop: '0.6rem', marginTop: '0.6rem' }}>
                                    <div className="badge-row">
                                        <strong>{field.label}</strong>
                                        <span className="chip">{getLabel(FORM_FIELD_SOURCE_LABELS, field.source, 'Profile')}</span>
                                    </div>
                                    {field.source !== 'requires_user_input' ? (
                                        <p className="muted-text">{field.value || '—'}</p>
                                    ) : (
                                        <div className="action-row" style={{ marginTop: '0.4rem' }}>
                                            <input
                                                type="text"
                                                value={fieldEdits[field.field] ?? ''}
                                                onChange={(e) => setFieldEdits((prev) => ({ ...prev, [field.field]: e.target.value }))}
                                                placeholder={field.notes || `Enter ${field.label}`}
                                            />
                                            <button
                                                type="button"
                                                className="button secondary-button"
                                                onClick={() => handleSaveField(field.field)}
                                                disabled={busy}
                                            >
                                                Save
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </section>
                    </div>

                    <aside className="review-sidebar" aria-label="Approval controls">
                        {subStatus === 'submitted' && (
                            <section className="surface-card">
                                <h2>Application Submitted</h2>
                                <p>
                                    Confirmation ID: <strong>{submission.submission?.confirmationId || 'Confirmed'}</strong>
                                </p>
                                <div style={{ marginTop: '0.75rem' }}>
                                    <Link className="button secondary-button" to="/applications">Back to Applied Jobs</Link>
                                </div>
                            </section>
                        )}

                        {subStatus === 'manual_action_required' && (
                            <section className="surface-card gate-card--amber">
                                <h2>Manual Action Required</h2>
                                <div className="warning-banner">
                                    Auto-apply could not complete. Please apply manually on the company site.
                                </div>
                                {submission.detection?.detail && <p className="muted-text">{submission.detection.detail}</p>}
                                {submission.applyUrl && (
                                    <div style={{ marginTop: '0.75rem' }}>
                                        <a className="button secondary-button" href={submission.applyUrl} target="_blank" rel="noopener noreferrer">
                                            Open external application
                                        </a>
                                    </div>
                                )}
                            </section>
                        )}

                        {subStatus === 'failed' && (
                            <section className="surface-card gate-card--primary">
                                <h2>Submission Failed</h2>
                                <p className="error-text">
                                    {submission.error?.code
                                        ? getErrorLabel(submission.error.code, submission.error?.message)
                                        : (submission.error?.message || 'Please verify manually on the company site.')}
                                </p>
                            </section>
                        )}

                        {subStatus === 'awaiting_approval' && (
                            <section className="surface-card gate-card--amber" aria-label="Gate 2 approval">
                                <h2>Gate 2 — Ready to submit</h2>
                                <p className="muted-text" style={{ margin: '0.5rem 0 1rem' }}>
                                    This will submit your application to {draft.targetRole?.company}.
                                </p>
                                <div className="action-row">
                                    <button
                                        type="button"
                                        className="button primary-button"
                                        onClick={() => setShowConfirmModal(true)}
                                        disabled={busy}
                                    >
                                        Submit Application
                                    </button>
                                    <button
                                        type="button"
                                        className="button secondary-button"
                                        onClick={handleGate2Abort}
                                        disabled={busy}
                                    >
                                        Abort
                                    </button>
                                </div>
                            </section>
                        )}

                        {!subStatus && draft.status === 'draft' && (
                            <section className="surface-card">
                                <h2>Step 1 — Answer Pending Questions</h2>
                                <p className="muted-text" style={{ margin: '0.5rem 0 1rem' }}>
                                    Complete the required questions before proceeding to Gate 1 approval.
                                </p>
                                {pendingQuestions.length > 0 && (
                                    <form onSubmit={handleSubmitPendingAnswers} className="stack-form">
                                        {pendingQuestions.map((q) => (
                                            <div className="form-field" key={q.id}>
                                                <label htmlFor={`pending-${q.id}`}>{q.question}</label>
                                                {q.userGuidance && <span className="muted-text">{q.userGuidance}</span>}
                                                <textarea
                                                    id={`pending-${q.id}`}
                                                    rows={2}
                                                    value={answerEdits[q.id] ?? ''}
                                                    onChange={(e) => setAnswerEdits((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                                />
                                            </div>
                                        ))}
                                        <button type="submit" className="button primary-button" disabled={busy}>
                                            Submit answers
                                        </button>
                                    </form>
                                )}
                            </section>
                        )}

                        {!subStatus && draft.status === 'ready_for_review' && (
                            <section className="surface-card gate-card--primary" aria-label="Gate 1 approval">
                                <h2>Ready for review</h2>
                                <p className="muted-text" style={{ margin: '0.5rem 0 1rem' }}>
                                    Approve to proceed to form-filling. You will still confirm before submission.
                                </p>
                                <div className="stack-form" style={{ marginBottom: '1rem' }}>
                                    <div className="form-field">
                                        <label htmlFor="gate1-reject-notes">Optional rejection notes</label>
                                        <textarea
                                            id="gate1-reject-notes"
                                            rows={2}
                                            value={rejectNotes}
                                            onChange={(e) => setRejectNotes(e.target.value)}
                                            placeholder="Reason for rejecting or items to adjust..."
                                        />
                                    </div>
                                </div>
                                <div className="action-row">
                                    <button
                                        type="button"
                                        className="button primary-button"
                                        onClick={() => handleGate1Decision('approved')}
                                        disabled={busy}
                                    >
                                        Approve
                                    </button>
                                    <button
                                        type="button"
                                        className="button secondary-button"
                                        onClick={() => handleGate1Decision('rejected')}
                                        disabled={busy}
                                    >
                                        Reject
                                    </button>
                                </div>
                            </section>
                        )}

                        <section className="surface-card">
                            <p className="muted-text">
                                You can cancel anytime before submission. We never submit without your approval.
                            </p>
                        </section>
                    </aside>
                </div>

                <TypedConfirmDialog
                    open={showConfirmModal}
                    companyName={draft.targetRole?.company}
                    roleTitle={draft.targetRole?.title}
                    submitting={busy}
                    onConfirm={handleGate2Confirm}
                    onCancel={() => setShowConfirmModal(false)}
                />

                {submissionPhase && (
                    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Submitting application">
                        <div className="surface-card modal-card">
                            <ProgressCard
                                title={submissionPhase === 'preparing' ? 'Preparing your application form...' : 'Submitting your application...'}
                                message="Please wait — this may take up to a minute."
                                pulsing
                                note="Do not close or refresh this window while submission is in progress."
                            />
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
}

export default ApplicationReviewPage;
