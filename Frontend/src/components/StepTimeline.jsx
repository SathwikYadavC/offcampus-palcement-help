import React from 'react';
import { IconCheck, IconX } from './icons.jsx';

function StepTimeline({ steps = [], orientation = 'vertical' }) {
    return (
        <ol className={`step-timeline is-${orientation}`}>
            {steps.map((item, idx) => {
                const status = item.status || 'pending';
                return (
                    <li
                        key={`${item.label}-${idx}`}
                        className={`step-timeline__item is-${status}`}
                        aria-current={status === 'current' ? 'step' : undefined}
                    >
                        <div className="step-timeline__marker" aria-hidden="true">
                            {status === 'done' ? (
                                <IconCheck size={14} />
                            ) : status === 'error' ? (
                                <IconX size={14} />
                            ) : status === 'current' ? (
                                <span className="pulse-dot" />
                            ) : (
                                <span className="step-timeline__num">{idx + 1}</span>
                            )}
                        </div>
                        <div className="step-timeline__body">
                            <span className="step-timeline__label">{item.label}</span>
                            {item.meta && <span className="muted-text step-timeline__meta">{item.meta}</span>}
                            {item.error && <span className="error-text step-timeline__error">{item.error}</span>}
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

export default StepTimeline;
