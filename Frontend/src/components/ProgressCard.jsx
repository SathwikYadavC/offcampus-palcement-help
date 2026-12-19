import React from 'react';

function ProgressCard({
    title,
    message,
    indeterminate = true,
    percent = null,
    pulsing = false,
    spinner = true,
    onCancel = null,
    cancelLabel = 'Cancel',
    note = ''
}) {
    const clampedPercent = typeof percent === 'number'
        ? Math.max(0, Math.min(100, percent))
        : null;

    return (
        <div className="surface-card progress-card" role="status" aria-live="polite">
            <div className="progress-card__header">
                <div className="progress-card__title-row">
                    {pulsing && <span className="pulse-dot" aria-hidden="true" />}
                    {spinner && <span className="spinner" aria-hidden="true" />}
                    <div>
                        {title && <strong className="progress-card__title">{title}</strong>}
                        {message && <p className="progress-card__message">{message}</p>}
                    </div>
                </div>
                {onCancel && (
                    <button
                        type="button"
                        className="button secondary-button"
                        onClick={onCancel}
                    >
                        {cancelLabel}
                    </button>
                )}
            </div>

            <div className="progress-bar" aria-hidden="true">
                <div
                    className={`progress-bar__fill${indeterminate && clampedPercent === null ? ' is-indeterminate' : ''}`}
                    style={clampedPercent !== null ? { width: `${clampedPercent}%` } : undefined}
                />
            </div>

            {note && <p className="muted-text progress-card__note">{note}</p>}
        </div>
    );
}

export default ProgressCard;
