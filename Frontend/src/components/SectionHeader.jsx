import React from 'react';

function SectionHeader({ eyebrow, title, accent, subhead, action }) {
    return (
        <header className="page-header page-header--split">
            <div>
                {eyebrow && <p className="eyebrow">{eyebrow}</p>}
                <h1>
                    {title}
                    {accent ? <> <span>{accent}</span></> : null}
                </h1>
                {subhead && <p className="page-header__subhead">{subhead}</p>}
            </div>
            {action && <div className="page-header__action">{action}</div>}
        </header>
    );
}

export default SectionHeader;
