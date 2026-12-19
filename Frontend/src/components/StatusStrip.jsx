import React from 'react';
import { Link } from 'react-router';
import { WORKFLOW_STEP_LABELS, getLabel } from '../features/shared/labels.js';

function StatusIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
        </svg>
    );
}

function StatusStrip({
    hasProfile = true,
    jobsCount = null,
    unscoredCount = 0,
    matchesCount = 0,
    pendingApprovals = 0,
    activeWorkflow = null
}) {
    const items = [];

    if (!hasProfile) {
        items.push({
            key: 'no-profile',
            label: 'Upload your resume to build your profile',
            to: '/onboarding',
            cta: 'Upload resume'
        });
    } else if (jobsCount === 0) {
        items.push({
            key: 'ready-discover',
            label: 'Ready to discover jobs',
            to: '/jobs',
            cta: 'Go to Jobs'
        });
    } else if (unscoredCount > 0) {
        items.push({
            key: 'unscored',
            label: `${unscoredCount} jobs ready to match`,
            to: '/jobs',
            cta: 'Score jobs'
        });
    }

    if (matchesCount > 0 && pendingApprovals === 0) {
        items.push({
            key: 'matches',
            label: `${matchesCount} matches ready to review`,
            to: '/jobs',
            cta: 'Review matches'
        });
    }

    if (pendingApprovals > 0) {
        items.push({
            key: 'approvals',
            label: `${pendingApprovals} applications waiting for your approval`,
            to: '/applications',
            cta: 'Review approvals'
        });
    }

    if (activeWorkflow?.threadId) {
        const stepText = getLabel(WORKFLOW_STEP_LABELS, activeWorkflow.currentStep, 'In progress');
        items.push({
            key: 'workflow',
            label: `Workflow in progress: ${stepText}`,
            to: `/workflow/${activeWorkflow.threadId}`,
            cta: 'View workflow',
            live: true
        });
    }

    if (items.length === 0) {
        return null;
    }

    return (
        <section className="status-strip surface-card" aria-label="Pipeline status">
            {items.map((item) => (
                <div className="status-strip__item" key={item.key}>
                    <div className="status-strip__left">
                        {item.live ? <span className="pulse-dot" aria-hidden="true" /> : <StatusIcon />}
                        <span>{item.label}</span>
                    </div>
                    <Link className="status-strip__link" to={item.to}>
                        {item.cta}
                    </Link>
                </div>
            ))}
        </section>
    );
}

export default StatusStrip;
