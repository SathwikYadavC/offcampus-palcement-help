import React from 'react';

function SkeletonCard({ lines = 3 }) {
    return (
        <div className="surface-card skeleton-card" aria-hidden="true">
            <div className="skeleton skeleton--title" />
            <div className="skeleton-card__chips">
                <div className="skeleton skeleton--chip" />
                <div className="skeleton skeleton--chip" />
            </div>
            {Array.from({ length: lines }).map((_, idx) => (
                <div
                    key={idx}
                    className={`skeleton skeleton--line${idx === lines - 1 ? ' is-short' : ''}`}
                />
            ))}
        </div>
    );
}

export default SkeletonCard;
