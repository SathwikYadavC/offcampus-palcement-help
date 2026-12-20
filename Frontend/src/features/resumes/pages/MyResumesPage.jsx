import React, { useCallback, useEffect, useState } from 'react';
import {
    deleteResume,
    downloadResumePdf,
    listResumes
} from '../services/resumes.api.js';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconDocument, IconDownload, IconTrash } from '../../../components/icons.jsx';

function formatBytes(bytes) {
    if (typeof bytes !== 'number' || bytes <= 0) return null;
    if (bytes < 1024) return `${bytes} B`;
    return `${Math.round(bytes / 1024)} KB`;
}

function MyResumesPage() {
    const [resumes, setResumes] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [downloadingId, setDownloadingId] = useState(null);
    const [error, setError] = useState('');

    const loadResumes = useCallback(async (pageNum = 1) => {
        setLoading(true);
        setError('');
        try {
            const res = await listResumes({ page: pageNum, limit: 20 });
            setResumes(res?.resumes || []);
            setPagination(res?.pagination || { page: pageNum, limit: 20, total: 0, totalPages: 1 });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load tailored resumes.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadResumes(1);
    }, [loadResumes]);

    const handleDownload = async (item) => {
        setDownloadingId(item.jobId);
        setError('');
        try {
            const blob = await downloadResumePdf(item.jobId);
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            const companySlug = (item.targetRole?.company || item.jobId || 'resume')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-');
            link.href = url;
            link.download = `tailored-resume-${companySlug}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not download resume PDF.');
        } finally {
            setDownloadingId(null);
        }
    };

    const handleDelete = async (item) => {
        if (!window.confirm('Delete this tailored resume?')) {
            return;
        }
        setError('');
        try {
            await deleteResume(item.jobId);
            setResumes((prev) => prev.filter((r) => r.jobId !== item.jobId));
        } catch (err) {
            setError(err.response?.data?.message || 'Could not delete tailored resume.');
        }
    };

    if (loading) {
        return (
            <main className="applymate-page">
                <div className="page-shell" role="status" aria-label="Loading resumes">
                    <div className="resumes-grid">
                        <SkeletonCard lines={2} />
                        <SkeletonCard lines={2} />
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="RESUMES"
                    title="Your tailored"
                    accent="resumes"
                    subhead="Every resume generated for a specific job."
                />

                {error && <p className="error-text" role="alert">{error}</p>}

                {resumes.length === 0 ? (
                    <EmptyState
                        icon={<IconDocument size={26} />}
                        title="No tailored resumes yet"
                        description="Go to Jobs to find a match and tailor a resume for it."
                        ctaLabel="Browse jobs"
                        ctaTo="/jobs"
                    />
                ) : (
                    <section className="resumes-grid" aria-label="Tailored resumes list">
                        {resumes.map((item) => {
                            const title = item.targetRole?.title
                                ? `${item.targetRole.title}${item.targetRole?.company ? ` — ${item.targetRole.company}` : ''}`
                                : 'Untitled resume';
                            const generatedAt = item.metadata?.generatedAt || item.createdAt;
                            const sizeLabel = formatBytes(item.pdf?.bytes);

                            return (
                                <article className="surface-card job-card" key={item._id || item.jobId}>
                                    <div className="job-card__header">
                                        <div className="badge-row" style={{ alignItems: 'flex-start' }}>
                                            <span className="icon-tile"><IconDocument size={20} /></span>
                                            <div>
                                                <h2>{title}</h2>
                                                {(item.targetRole?.company || item.targetRole?.title) && (
                                                    <p className="muted-text">
                                                        Source: {item.targetRole?.company || 'Company'} — {item.targetRole?.title || 'Role'}
                                                    </p>
                                                )}
                                                <p className="muted-text">
                                                    {generatedAt ? `Generated: ${new Date(generatedAt).toLocaleDateString()}` : ''}
                                                    {sizeLabel ? ` · ${sizeLabel}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="action-row">
                                        <button
                                            type="button"
                                            className="button primary-button"
                                            onClick={() => handleDownload(item)}
                                            disabled={downloadingId === item.jobId}
                                        >
                                            <IconDownload size={15} />{' '}
                                            {downloadingId === item.jobId ? 'Downloading...' : 'Download PDF'}
                                        </button>
                                        <button
                                            type="button"
                                            className="button secondary-button"
                                            onClick={() => handleDelete(item)}
                                        >
                                            <IconTrash size={15} /> Delete
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </section>
                )}

                {pagination.totalPages > 1 && (
                    <nav className="pagination-row" aria-label="Resumes pagination">
                        <button
                            type="button"
                            className="button secondary-button"
                            disabled={pagination.page <= 1}
                            onClick={() => loadResumes(pagination.page - 1)}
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
                            onClick={() => loadResumes(pagination.page + 1)}
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </main>
    );
}

export default MyResumesPage;
