import React from 'react';
import { Link } from 'react-router';

function EmptyState({ icon, title, description, ctaLabel, ctaTo, onClick }) {
    return (
        <section className="surface-card empty-state">
            {icon && <div className="empty-state__icon">{icon}</div>}
            <h2 className="empty-state__title">{title}</h2>
            {description && <p className="muted-text empty-state__desc">{description}</p>}
            {ctaLabel && ctaTo && (
                <Link className="button primary-button" to={ctaTo}>
                    {ctaLabel}
                </Link>
            )}
            {ctaLabel && !ctaTo && onClick && (
                <button type="button" className="button primary-button" onClick={onClick}>
                    {ctaLabel}
                </button>
            )}
        </section>
    );
}

export default EmptyState;
