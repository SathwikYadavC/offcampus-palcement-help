import React from 'react';
import { Link } from 'react-router';
import { IconSpark } from '../../../components/icons.jsx';

function AuthCard({ title, subtitle, children, footer }) {
    return (
        <main className="applymate-page auth-page">
            <div className="auth-card surface-card">
                <Link className="auth-brand" to="/" aria-label="ApplyMate AI home">
                    <span className="icon-tile"><IconSpark size={18} /></span>
                    <span>ApplyMate <span>AI</span></span>
                </Link>
                <div>
                    <h1 className="auth-title">{title}</h1>
                    {subtitle && <p className="auth-subtitle">{subtitle}</p>}
                </div>
                <div className="auth-form-body">{children}</div>
                {footer && <div className="auth-footer">{footer}</div>}
            </div>
        </main>
    );
}

export default AuthCard;
