import React, { useEffect, useState } from 'react';
import SectionHeader from '../../../components/SectionHeader.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import { IconExternalLink, IconSearch, IconUpload } from '../../../components/icons.jsx';
import {
    ingestWhatsappJobs,
    listJobSuggestions,
    updateJobSuggestionStatus
} from '../services/admin.api.js';

function displayUser(suggestion) {
    const user = suggestion?.userId;
    if (user && typeof user === 'object') {
        return user.username || user.email || String(user._id || 'User');
    }
    return String(user || 'User');
}

function displayJobTitle(suggestion) {
    const job = suggestion?.jobId;
    if (!job || typeof job !== 'object') return 'Job listing';
    return job.role?.title || 'Job listing';
}

function displayCompany(suggestion) {
    const job = suggestion?.jobId;
    if (!job || typeof job !== 'object') return '';
    return job.company?.name || '';
}

function messagesFromFile(fileName, content) {
    if (fileName.toLowerCase().endsWith('.json')) {
        try {
            const parsed = JSON.parse(content);
            const items = Array.isArray(parsed)
                ? parsed
                : (parsed.messages || parsed.jobs || parsed.data || [parsed]);
            return (Array.isArray(items) ? items : [items])
                .map((item) => {
                    if (typeof item === 'string') return item;
                    return item.message || item.text || item.body || item.content || JSON.stringify(item);
                })
                .filter(Boolean)
                .join('\n\n');
        } catch {
            return content;
        }
    }
    return content;
}

function AdminWhatsappJobsPage() {
    const [rawText, setRawText] = useState('');
    const [uploadedFileName, setUploadedFileName] = useState('');
    const [fileError, setFileError] = useState('');
    const [sourceChannel, setSourceChannel] = useState('Official Jobs Channel');
    const [minScore, setMinScore] = useState(60);
    const [ingesting, setIngesting] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [statusFilter, setStatusFilter] = useState('new');
    const [loadingSuggestions, setLoadingSuggestions] = useState(true);
    const [updatingId, setUpdatingId] = useState('');

    const loadSuggestions = async (page = 1) => {
        setLoadingSuggestions(true);
        try {
            const res = await listJobSuggestions({
                status: statusFilter,
                page,
                limit: 20
            });
            setSuggestions(res?.items || []);
            setPagination(res?.pagination || { page, limit: 20, total: 0, totalPages: 1 });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load job suggestions.');
        } finally {
            setLoadingSuggestions(false);
        }
    };

    useEffect(() => {
        loadSuggestions(1);
    }, [statusFilter]);

    const handleFile = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setFileError('');
        if (file.size > 51200) {
            setFileError('File is too large. Use a file under 50 KB.');
            return;
        }

        try {
            const content = await file.text();
            const messages = messagesFromFile(file.name, content);
            if (!messages.trim()) {
                setFileError('That file does not contain any message text.');
                return;
            }
            setRawText((current) => (current.trim() ? `${current.trim()}\n\n${messages.trim()}` : messages.trim()));
            setUploadedFileName(file.name);
        } catch {
            setFileError('Could not read that file. Try pasting the message instead.');
        }
    };

    const clearMessages = () => {
        setRawText('');
        setUploadedFileName('');
        setFileError('');
        setResult(null);
    };

    const handleIngest = async (event) => {
        event.preventDefault();
        setError('');
        setResult(null);
        setIngesting(true);

        try {
            const res = await ingestWhatsappJobs({
                rawText,
                sourceChannel,
                minScore: Number(minScore),
                generateSuggestions: true
            });
            setResult(res);
            await loadSuggestions(1);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not ingest WhatsApp job messages.');
        } finally {
            setIngesting(false);
        }
    };

    const handleStatusChange = async (id, status) => {
        setUpdatingId(String(id));
        setError('');
        try {
            await updateJobSuggestionStatus(id, status);
            await loadSuggestions(pagination.page || 1);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not update suggestion status.');
        } finally {
            setUpdatingId('');
        }
    };

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="ADMIN"
                    title="WhatsApp"
                    accent="Official Jobs"
                    subhead="Upload or paste official job messages. The app scans the linked JD and suggests matching users."
                />

                {error && <p className="error-text" role="alert">{error}</p>}

                <form className="surface-card" onSubmit={handleIngest} style={{ marginBottom: '1.25rem' }}>
                    <div className="form-field">
                        <label className="form-label" htmlFor="wa-source">Source channel</label>
                        <input
                            id="wa-source"
                            className="form-input"
                            value={sourceChannel}
                            onChange={(event) => setSourceChannel(event.target.value)}
                            placeholder="Official Jobs Channel"
                        />
                    </div>

                    <div className="form-field">
                        <label className="form-label" htmlFor="wa-min-score">Minimum suggestion score</label>
                        <input
                            id="wa-min-score"
                            className="form-input"
                            type="number"
                            min="0"
                            max="100"
                            value={minScore}
                            onChange={(event) => setMinScore(event.target.value)}
                        />
                    </div>

                    <div className="form-field">
                        <label className="form-label" htmlFor="wa-file">Upload messages</label>
                        <div className="badge-row">
                            <label className="button secondary-button" htmlFor="wa-file">
                                <IconUpload size={14} /> Choose .txt or .json
                            </label>
                            <input
                                id="wa-file"
                                type="file"
                                accept=".txt,.json,text/plain,application/json"
                                onChange={handleFile}
                                style={{ display: 'none' }}
                            />
                            {uploadedFileName && <span className="chip">{uploadedFileName}</span>}
                            {rawText && (
                                <button type="button" className="button secondary-button" onClick={clearMessages}>
                                    Clear messages
                                </button>
                            )}
                        </div>
                        {fileError && <p className="error-text" role="alert">{fileError}</p>}
                        <p className="muted-text">
                            Uploaded content is appended to the text box. You can still paste or edit messages manually.
                        </p>
                    </div>

                    <div className="form-field">
                        <label className="form-label" htmlFor="wa-message">WhatsApp message text</label>
                        <textarea
                            id="wa-message"
                            className="form-input"
                            rows={10}
                            value={rawText}
                            onChange={(event) => {
                                setRawText(event.target.value);
                                if (!event.target.value) setUploadedFileName('');
                            }}
                            placeholder={'Hiring: Frontend Engineer at Acme, Bengaluru\nApply: https://acme.wd5.myworkdayjobs.com/...'}
                        />
                        <p className="muted-text">
                            Only HTTPS links are used. Aggregator and shortener links are rejected.
                        </p>
                    </div>

                    <button
                        type="submit"
                        className="button primary-button"
                        disabled={ingesting || !rawText.trim()}
                    >
                        {ingesting ? 'Scanning jobs...' : 'Scan links and suggest users'}
                    </button>
                </form>

                {result && (
                    <section className="surface-card" style={{ marginBottom: '1.25rem' }}>
                        <h2>Last scan</h2>
                        <p className="muted-text">
                            {result.totalLinks} link(s) found: {result.ingested} ingested, {result.rejected} rejected, {result.failed} failed.
                        </p>

                        <div className="jobs-list">
                            {(result.results || []).map((item) => (
                                <div className="surface-card" key={item.url}>
                                    <div className="badge-row">
                                        <span className={`chip ${item.status === 'ingested' ? 'badge-green' : 'badge-red'}`}>
                                            {item.status}
                                        </span>
                                        {item.domainStatus && <span className="chip">{item.domainStatus}</span>}
                                    </div>
                                    <p className="muted-text" style={{ wordBreak: 'break-all' }}>{item.url}</p>
                                    {item.reason && <p className="error-text">{item.reason}</p>}
                                    {item.job && (
                                        <p>
                                            {item.job.role?.title} at {item.job.company?.name}
                                            {' — '}
                                            {item.suggestions?.length || 0} suggested user(s)
                                        </p>
                                    )}
                                    {item.matching?.skipped?.length > 0 && (
                                        <p className="muted-text">
                                            {item.matching.skipped.length} profile(s) skipped by role/location/score filters.
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                <section className="surface-card">
                    <div className="badge-row" style={{ justifyContent: 'space-between' }}>
                        <h2>Suggested users</h2>
                        <label className="badge-row" style={{ fontSize: '0.9rem' }}>
                            <span className="muted-text">Status:</span>
                            <select
                                className="form-input form-select"
                                value={statusFilter}
                                onChange={(event) => setStatusFilter(event.target.value)}
                                style={{ width: 'auto', minHeight: '36px' }}
                            >
                                <option value="new">New</option>
                                <option value="sent">Sent</option>
                                <option value="dismissed">Dismissed</option>
                                <option value="">All</option>
                            </select>
                        </label>
                    </div>

                    {loadingSuggestions ? (
                        <SkeletonCard lines={3} />
                    ) : suggestions.length === 0 ? (
                        <EmptyState
                            icon={<IconSearch size={26} />}
                            title="No suggestions yet"
                            description="Ingest an official WhatsApp job message to generate job-to-user suggestions."
                        />
                    ) : (
                        <div className="jobs-list">
                            {suggestions.map((suggestion) => {
                                const job = suggestion.jobId;
                                const applyUrl = job && typeof job === 'object' ? job.applyUrl : '';
                                const isUpdating = updatingId === String(suggestion._id);

                                return (
                                    <article className="surface-card" key={suggestion._id}>
                                        <div className="badge-row" style={{ justifyContent: 'space-between' }}>
                                            <div>
                                                <h3>{displayUser(suggestion)}</h3>
                                                <p className="muted-text">
                                                    {displayJobTitle(suggestion)}
                                                    {displayCompany(suggestion) ? ` at ${displayCompany(suggestion)}` : ''}
                                                </p>
                                            </div>
                                            <span className="chip badge-green">{suggestion.score}% match</span>
                                        </div>

                                        {suggestion.explanation && (
                                            <p className="muted-text">{suggestion.explanation}</p>
                                        )}

                                        <div className="badge-row">
                                            <span className="chip">{suggestion.status}</span>
                                            {applyUrl && (
                                                <a
                                                    className="button secondary-button"
                                                    href={applyUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    Official apply link <IconExternalLink size={14} />
                                                </a>
                                            )}
                                            <button
                                                type="button"
                                                className="button secondary-button"
                                                disabled={isUpdating || suggestion.status === 'sent'}
                                                onClick={() => handleStatusChange(suggestion._id, 'sent')}
                                            >
                                                Mark sent
                                            </button>
                                            <button
                                                type="button"
                                                className="button secondary-button"
                                                disabled={isUpdating || suggestion.status === 'dismissed'}
                                                onClick={() => handleStatusChange(suggestion._id, 'dismissed')}
                                            >
                                                Dismiss
                                            </button>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}

                    {pagination.totalPages > 1 && (
                        <nav className="pagination-row" aria-label="Suggestions pagination">
                            <button
                                type="button"
                                className="button secondary-button"
                                disabled={pagination.page <= 1}
                                onClick={() => loadSuggestions(pagination.page - 1)}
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
                                onClick={() => loadSuggestions(pagination.page + 1)}
                            >
                                Next
                            </button>
                        </nav>
                    )}
                </section>
            </div>
        </main>
    );
}

export default AdminWhatsappJobsPage;
