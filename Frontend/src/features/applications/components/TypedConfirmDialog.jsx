import React, { useState } from 'react';
import { IconSend } from '../../../components/icons.jsx';

function TypedConfirmDialog({ open, companyName, roleTitle, submitting, onConfirm, onCancel }) {
    const [typedValue, setTypedValue] = useState('');

    if (!open) {
        return null;
    }

    const expected = String(companyName || '').trim().toLowerCase();
    const matches = expected.length > 0 && typedValue.trim().toLowerCase() === expected;

    const handleSubmit = (event) => {
        event.preventDefault();
        if (!matches || submitting) return;
        onConfirm();
    };

    return (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-submission-title">
            <div className="surface-card modal-card gate-card--amber">
                <div className="badge-row" style={{ marginBottom: '0.5rem' }}>
                    <span className="icon-tile"><IconSend size={18} /></span>
                    <h2 id="confirm-submission-title">Confirm Submission</h2>
                </div>
                <p className="muted-text" style={{ margin: '0.75rem 0' }}>
                    This will submit your application to <strong>{companyName}</strong> for the{' '}
                    <strong>{roleTitle}</strong> role. This action cannot be undone. Type the company
                    name below to confirm.
                </p>

                <form onSubmit={handleSubmit} className="stack-form">
                    <div className="form-field">
                        <label htmlFor="typed-company-confirm">Company name ({companyName})</label>
                        <input
                            id="typed-company-confirm"
                            type="text"
                            value={typedValue}
                            onChange={(e) => setTypedValue(e.target.value)}
                            placeholder={companyName}
                            autoComplete="off"
                            style={{
                                background: '#202636',
                                border: '1px solid #2b3340',
                                color: '#f4f6fb',
                                borderRadius: '8px',
                                padding: '0.65rem 0.85rem'
                            }}
                        />
                    </div>

                    <div className="action-row">
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => {
                                setTypedValue('');
                                onCancel();
                            }}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="button primary-button"
                            disabled={!matches || submitting}
                        >
                            {submitting ? 'Submitting...' : 'Confirm & Submit'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default TypedConfirmDialog;
