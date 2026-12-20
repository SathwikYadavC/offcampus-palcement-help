import React, { useEffect, useState } from 'react';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconExternalLink, IconSearch } from '../../../components/icons.jsx';
import { listMyJobSuggestions } from '../services/jobSuggestion.api.js';

function locationText(location) {
    if (!location) return '';
    const parts = [location.city, location.region, location.country].filter(Boolean);
    if (location.remote) parts.push('Remote');
    return parts.join(', ');
}

function SuggestedJobsPage() {
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = async (page = 1) => {
        setLoading(true);
        setError('');
        try {
            const res = await listMyJobSuggestions({ page, limit: 20 });
            setItems(res?.items || []);
            setPagination(res?.pagination || { page, limit: 20, total: 0, totalPages: 1 });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load your suggested jobs.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load(1);
    }, []);

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="CURATED FOR YOU"
                    title="Suggested"
                    accent="Official Jobs"
                    subhead="These roles were picked from official company career pages and sent by an admin. Apply links open the company's own site."
                />

                {error && <p className="error-text" role="alert">{error}</p>}

                {loading ? (
                    <div className="jobs-list" role="status" aria-label="Loading suggested jobs">
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                    </div>
                ) : items.length === 0 ? (
                    <EmptyState
                        icon={<IconSearch size={26} />}
                        title="No suggested jobs yet"
                        description="When an admin sends an official job that matches your profile, it will appear here."
                    />
                ) : (
                    <>
                        <div className="jobs-list">
                            {items.map((suggestion) => {
                                const job = suggestion.jobId;
                                const applyUrl = job?.applyUrl || '';
                                const place = locationText(job?.location);

                                return (
                                    <article className="surface-card job-card" key={suggestion._id}>
                                        <div className="job-card__header">
                                            <div className="badge-row" style={{ alignItems: 'flex-start' }}>
                                                <span className="company-avatar" aria-hidden="true">
                                                    {(job?.company?.name || 'C').charAt(0).toUpperCase()}
                                                </span>
                                                <div>
                                                    <h2>{job?.role?.title || 'Job opening'}</h2>
                                                    <p className="muted-text">
                                                        {job?.company?.name || 'Company'}
                                                        {place ? ` · ${place}` : ''}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="badge-row">
                                                <span className="chip badge-green">{suggestion.score}% match</span>
                                                {job?.employmentType && <span className="chip">{job.employmentType}</span>}
                                                {job?.experienceLevel && <span className="chip">{job.experienceLevel}</span>}
                                            </div>
                                        </div>

                                        {suggestion.explanation && (
                                            <p className="muted-text match-explanation">{suggestion.explanation}</p>
                                        )}

                                        {job?.skills?.required?.length > 0 && (
                                            <div className="chip-list">
                                                {job.skills.required.slice(0, 6).map((skill) => (
                                                    <span className="chip badge-amber" key={skill}>{skill}</span>
                                                ))}
                                            </div>
                                        )}

                                        <div className="badge-row">
                                            <span className="chip">Official career page</span>
                                            {applyUrl && (
                                                <a
                                                    className="button primary-button"
                                                    href={applyUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    Apply on company site <IconExternalLink size={14} />
                                                </a>
                                            )}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>

                        {pagination.totalPages > 1 && (
                            <nav className="pagination-row" aria-label="Suggested jobs pagination">
                                <button
                                    type="button"
                                    className="button secondary-button"
                                    disabled={pagination.page <= 1}
                                    onClick={() => load(pagination.page - 1)}
                                >
                                    Previous
                                </button>
                                <span className="muted-text">
                                    Page {pagination.page} of {pagination.totalPages}
                                </span>
                                <button
                                    type="button"
                                    className="button secondary-button"
                                    disabled={pagination.page >= pagination.totalPages}
                                    onClick={() => load(pagination.page + 1)}
                                >
                                    Next
                                </button>
                            </nav>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}

export default SuggestedJobsPage;
