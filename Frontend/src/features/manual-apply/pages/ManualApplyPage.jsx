import React, { useState } from 'react';
import SectionHeader from '../../../components/SectionHeader.jsx';
import { IconExternalLink } from '../../../components/icons.jsx';
import { MANUAL_APPLY_LABELS } from '../../shared/labels.js';
import {
    discoverManualJob,
    runManualMatching,
    generateTailoredResume,
    downloadTailoredResumePdf
} from '../services/manualApply.api.js';

function getMatchTier(score) {
    if (typeof score !== 'number') return { className: 'chip', label: 'Not scored' };
    if (score >= 40) return { className: 'chip badge-green', label: `${score}% match` };
    if (score >= 30) return { className: 'chip badge-amber', label: `${score}% match` };
    return { className: 'chip badge-red', label: `${score}% match` };
}

function ManualApplyPage() {
    const [url, setUrl] = useState('');
    const [urlError, setUrlError] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [job, setJob] = useState(null);
    const [match, setMatch] = useState(null);
    const [tailoring, setTailoring] = useState(false);
    const [tailored, setTailored] = useState(false);
    const [downloading, setDownloading] = useState(false);

    const reset = () => {
        setUrl('');
        setUrlError('');
        setError('');
        setLoading(false);
        setJob(null);
        setMatch(null);
        setTailoring(false);
        setTailored(false);
        setDownloading(false);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setUrlError('');
        setError('');
        setJob(null);
        setMatch(null);
        setTailored(false);

        let parsedUrl;
        try {
            parsedUrl = new URL(url);
        } catch {
            parsedUrl = null;
        }
        if (!parsedUrl || !['http:', 'https:'].includes(parsedUrl.protocol)) {
            setUrlError(MANUAL_APPLY_LABELS.urlError);
            return;
        }

        setLoading(true);
        try {
            const discovery = await discoverManualJob(parsedUrl.toString());
            const discoveredJob = discovery?.listings?.[0];
            if (!discoveredJob?._id || discovery?.errors?.length > 0 && discovery?.listings?.length === 0) {
                throw new Error(MANUAL_APPLY_LABELS.discoveryError);
            }

            const matching = await runManualMatching(discoveredJob._id);
            const discoveredMatch = (matching?.matches || []).find(
                (item) => String(item.jobId) === String(discoveredJob._id)
            ) || null;
            setJob(discoveredJob);
            setMatch(discoveredMatch);
        } catch (err) {
            setError(err.response?.data?.message || err.message || MANUAL_APPLY_LABELS.discoveryError);
        } finally {
            setLoading(false);
        }
    };

    const handleTailor = async () => {
        if (!job?._id) return;
        setTailoring(true);
        setError('');
        try {
            await generateTailoredResume(job._id);
            setTailored(true);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not tailor your resume.');
        } finally {
            setTailoring(false);
        }
    };

    const handleDownload = async () => {
        if (!job?._id) return;
        setDownloading(true);
        setError('');
        try {
            const blob = await downloadTailoredResumePdf(job._id);
            const objectUrl = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = `tailored-resume-${job.company?.name || job._id}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not download the tailored resume.');
        } finally {
            setDownloading(false);
        }
    };

    const locText = [job?.location?.city, job?.location?.region, job?.location?.country]
        .filter(Boolean)
        .join(', ');
    const matchTier = getMatchTier(match?.score);
    const missingRequired = match?.missingSkills?.required || [];

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow={MANUAL_APPLY_LABELS.eyebrow}
                    title={MANUAL_APPLY_LABELS.title}
                    subhead={MANUAL_APPLY_LABELS.subhead}
                />

                {!job && (
                    <form
                        className="surface-card stack-form"
                        onSubmit={handleSubmit}
                        style={{ maxWidth: '680px', margin: '0 auto', padding: '1.5rem' }}
                    >
                        <div className="form-field">
                            <label className="form-label" htmlFor="manual-job-url">Job URL</label>
                            <input
                                id="manual-job-url"
                                type="url"
                                className="form-input"
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                placeholder="https://..."
                                autoComplete="url"
                            />
                        </div>
                        {urlError && <p className="error-text" role="alert">{urlError}</p>}
                        {error && <p className="error-text" role="alert">{error}</p>}
                        <div className="action-row" style={{ justifyContent: 'flex-end' }}>
                            <button type="submit" className="button primary-button" disabled={loading}>
                                {loading ? 'Preparing application...' : 'Prepare application'}
                            </button>
                        </div>
                    </form>
                )}

                {job && (
                    <section aria-label="Manual application result" style={{ maxWidth: '900px', margin: '0 auto' }}>
                        <article className="surface-card job-card">
                            <div className="job-card__header">
                                <div>
                                    <h2>{job.role?.title || 'Job role'}</h2>
                                    <p className="muted-text">
                                        {job.company?.name || 'Company'}
                                        {locText ? ` · ${locText}` : ''}
                                    </p>
                                </div>
                                <div className="badge-row">
                                    {job.location?.remote && <span className="chip">Remote</span>}
                                    {match && <span className={matchTier.className}>{matchTier.label}</span>}
                                </div>
                            </div>

                            <a
                                className="button secondary-button"
                                href={job.applyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Open job on {job.company?.name || 'company'} site <IconExternalLink size={14} />
                            </a>

                            {match && (
                                <div className="match-details">
                                    {missingRequired.length > 0 ? (
                                        <div className="missing-skills-block">
                                            <span className="muted-text">Missing required skills:</span>
                                            <div className="chip-list">
                                                {missingRequired.slice(0, 6).map((skill) => (
                                                    <span className="chip badge-amber" key={skill}>{skill}</span>
                                                ))}
                                            </div>
                                        </div>
                                    ) : (
                                        <p className="good-text">No missing required skills</p>
                                    )}
                                </div>
                            )}

                            <div className="action-row" style={{ marginTop: '1rem' }}>
                                {!tailored ? (
                                    <button
                                        type="button"
                                        className="button primary-button"
                                        onClick={handleTailor}
                                        disabled={tailoring}
                                    >
                                        {tailoring ? 'Tailoring resume...' : MANUAL_APPLY_LABELS.tailorButton}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        className="button primary-button"
                                        onClick={handleDownload}
                                        disabled={downloading}
                                    >
                                        {downloading ? 'Downloading...' : MANUAL_APPLY_LABELS.downloadButton}
                                    </button>
                                )}
                                <button type="button" className="button secondary-button" onClick={reset}>Start over</button>
                            </div>

                            {error && <p className="error-text" role="alert">{error}</p>}

                            <div className="review-section">
                                <p className="section-label">HOW TO APPLY — STEP BY STEP</p>
                                <ol>
                                    <li>Open the job page.</li>
                                    <li>{tailored ? 'Download your tailored resume.' : 'Download your tailored resume after tailoring.'}</li>
                                    <li>Submit your application on the company site yourself.</li>
                                </ol>
                            </div>
                        </article>
                    </section>
                )}
            </div>
        </main>
    );
}

export default ManualApplyPage;
