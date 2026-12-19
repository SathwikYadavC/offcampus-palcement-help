import React from 'react';
import EmptyState from './EmptyState.jsx';
import { IconClock } from './icons.jsx';

function ComingSoonPage({ title }) {
    return (
        <main className="applymate-page">
            <div className="page-shell">
                <EmptyState
                    icon={<IconClock size={26} />}
                    title={title || 'Coming Soon'}
                    description="This view is being prepared and will be available soon."
                    ctaLabel="Back to Dashboard"
                    ctaTo="/dashboard"
                />
            </div>
        </main>
    );
}

export default ComingSoonPage;
