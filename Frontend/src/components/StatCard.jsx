import React from 'react';
import { Link } from 'react-router';

function StatCard({ label, value, tone = 'default', icon, to, onClick, active = false }) {
    const content = (
        <>
            <div className="stat-card__top">
                <span className="stat-card__label">{label}</span>
                {icon && <span className={`icon-tile stat-card__icon is-${tone}`}>{icon}</span>}
            </div>
            <strong className="stat-card__value">{value}</strong>
        </>
    );

    const cls = `surface-card stat-card is-${tone}${active ? ' is-active' : ''}`;

    if (to) {
        return <Link className={cls} to={to}>{content}</Link>;
    }
    if (onClick) {
        return (
            <button type="button" className={`${cls} stat-card--button`} onClick={onClick}>
                {content}
            </button>
        );
    }
    return <article className={cls}>{content}</article>;
}

export default StatCard;
