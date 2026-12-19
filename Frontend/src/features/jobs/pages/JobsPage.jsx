import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { discoverJobs, listJobs, listSubmissions } from '../services/jobs.api.js';
import { listMatches, runMatching } from '../../matching/services/matching.api.js';
import ProgressCard from '../../../components/ProgressCard.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconCheck, IconExternalLink, IconRefresh, IconSearch, IconX } from '../../../components/icons.jsx';
import {
    ATS_LABELS,
    JOB_SKILLS_SOURCE_LABELS,
    MATCH_TIER_LABELS,
    SKILLS_EXTRACTION_SOURCE_LABELS,
    getLabel
} from '../../shared/labels.js';

const MANUAL_ATS_SET = new Set(['workday', 'ashby', 'smartrecruiters', 'unknown', 'generic']);

/**
 * Derives manual-apply status using explicit job.ats (if present), host
 * heuristics from applyUrl, and the latest ApplicationSubmission status.
 */
export function evaluateManualApplyWarning(job, submission) {
    if (submission) {
        const blockers = submission.detection || {};
        const hasBlocker = Boolean(
            blockers.captcha || blockers.otp || blockers.loginWall || blockers.twoFactor || blockers.antiBot
        );
        if (submission.status === 'manual_action_required' && hasBlocker) {
            return {
                warn: true,
                message: 'Manual application required — safety blocker detected on this portal.'
            };
        }
        if (submission.status === 'failed' && submission.error?.code === 'SUBMISSION_UNVERIFIED') {
            return {
                warn: true,
                message: 'Previous submission could not be verified — please verify or apply manually.'
            };
        }
    }

    if (job?.ats && MANUAL_ATS_SET.has(job.ats)) {
        const atsName = getLabel(ATS_LABELS, job.ats, 'This portal');
        return {
            warn: true,
            message: `${atsName} requires manual application on the company portal.`
        };
    }

    if (!job?.ats && job?.applyUrl) {
        let host = '';
        try {
            host = new URL(job.applyUrl).hostname.toLowerCase();
        } catch {
            host = '';
        }

        if (host.includes('boards.greenhouse.io') || host.includes('jobs.lever.co')) {
            return { warn: false, message: '' };
        }
        if (
            host.includes('workday.com') ||
            host.includes('myworkdayjobs.com') ||
            host.includes('ashbyhq.com') ||
            host.includes('smartrecruiters.com')
        ) {
            return {
                warn: true,
                message: 'This ATS requires manual application on the company portal.'
            };
        }
        return {
            warn: true,
            message: 'Auto-apply may not work for this site — you can try, but you may need to apply manually.'
        };
    }

    return { warn: false, message: '' };
}

function getExtractionBadge(source, map = SKILLS_EXTRACTION_SOURCE_LABELS) {
    const label = getLabel(map, source, getLabel(map, 'deterministic', 'Explicitly required'));
    if (source === 'gemini' || source === 'mixed') {
        return { label, className: 'badge-amber' };
    }
    return { label, className: 'badge-green' };
}

function getMatchTier(match) {
    if (!match || typeof match.score !== 'number') {
        return {
            tier: 'unscored',
            className: 'chip',
            label: 'Not scored',
            tooltip: getLabel(MATCH_TIER_LABELS, 'unscored')
        };
    }
    if (match.score >= 40) {
        return {
            tier: 'good',
            className: 'chip badge-green',
            label: `${match.score}% match`,
            tooltip: getLabel(MATCH_TIER_LABELS, 'good')
        };
    }
    if (match.score >= 30) {
        return {
            tier: 'low',
            className: 'chip badge-amber',
            label: `${match.score}% match`,
            tooltip: getLabel(MATCH_TIER_LABELS, 'low')
        };
    }
    return {
        tier: 'weak',
        className: 'chip badge-red',
        label: `${match.score}% match`,
        tooltip: getLabel(MATCH_TIER_LABELS, 'weak')
    };
}

function deriveSourceLabel(source) {
    if (source?.name) return source.name;
    if (source?.url) {
        try {
            return new URL(source.url).hostname.replace(/^www\./, '');
        } catch {
            return 'Configured source';
        }
    }
    return 'Configured source';
}

function JobsPage() {
    const [jobs, setJobs] = useState([]);
    const [matches, setMatches] = useState([]);
    const [submissionsByJob, setSubmissionsByJob] = useState({});
    const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [discovering, setDiscovering] = useState(false);
    const [discoveryPhase, setDiscoveryPhase] = useState('');
    const [matchingTotal, setMatchingTotal] = useState(0);
    const [discoveryErrors, setDiscoveryErrors] = useState([]);
    const [scoringJobId, setScoringJobId] = useState('');
    const [hasDiscovered, setHasDiscovered] = useState(false);
    const [discoverySummary, setDiscoverySummary] = useState(null);
    const [skippedJobs, setSkippedJobs] = useState(() => new Set());
    const [tierFilter, setTierFilter] = useState('all');
    const [manualOnlyFilter, setManualOnlyFilter] = useState(false);
    const [sourceFilter, setSourceFilter] = useState('all');
    const [sortBy, setSortBy] = useState('best');
    const [error, setError] = useState('');

    const loadPage = async (pageNum) => {
        setLoading(true);
        setError('');
        try {
            const [jobsRes, matchesRes, subRes] = await Promise.all([
                listJobs({ page: pageNum, limit: 10 }),
                listMatches({ limit: 200 }).catch(() => ({ matches: [] })),
                listSubmissions({ limit: 100 }).catch(() => ({ submissions: [] }))
            ]);

            setJobs(jobsRes?.jobs || []);
            setMatches(matchesRes?.matches || []);
            setPagination(jobsRes?.pagination || { page: pageNum, limit: 10, total: 0, totalPages: 1 });

            const map = {};
            for (const sub of subRes?.submissions || []) {
                const jid = String(sub.jobId);
                if (!map[jid]) {
                    map[jid] = sub;
                }
            }
            setSubmissionsByJob(map);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not load jobs.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadPage(1);
    }, []);

    const matchByJobId = useMemo(
        () => new Map(matches.map((m) => [String(m.jobId), m])),
        [matches]
    );

    const sourceSummary = useMemo(() => {
        const map = new Map();
        for (const job of jobs) {
            const name = deriveSourceLabel(job.source);
            const prev = map.get(name) || { name, count: 0, error: false };
            prev.count += 1;
            map.set(name, prev);
        }
        for (const err of discoveryErrors) {
            const name = deriveSourceLabel({ url: err?.sourceUrl, name: err?.sourceType });
            if (!map.has(name)) {
                map.set(name, { name, count: 0, error: true });
            }
        }
        return Array.from(map.values());
    }, [jobs, discoveryErrors]);

    const visibleSortedJobs = useMemo(() => {
        return jobs
            .filter((job) => !skippedJobs.has(String(job._id || job.fingerprint)))
            .filter((job) => {
                const match = matchByJobId.get(String(job._id));
                const tier = getMatchTier(match).tier;
                if (tierFilter !== 'all' && tier !== tierFilter) return false;
                if (manualOnlyFilter) {
                    const sub = submissionsByJob[String(job._id)];
                    if (!evaluateManualApplyWarning(job, sub).warn) return false;
                }
                if (sourceFilter !== 'all' && deriveSourceLabel(job.source) !== sourceFilter) return false;
                return true;
            })
            .slice()
            .sort((a, b) => {
                if (sortBy === 'newest') {
                    const dateA = a.postedAt ? new Date(a.postedAt).getTime() : 0;
                    const dateB = b.postedAt ? new Date(b.postedAt).getTime() : 0;
                    return dateB - dateA;
                }
                const matchA = matchByJobId.get(String(a._id));
                const matchB = matchByJobId.get(String(b._id));
                const scoreA = typeof matchA?.score === 'number' ? matchA.score : -1;
                const scoreB = typeof matchB?.score === 'number' ? matchB.score : -1;
                return scoreB - scoreA;
            });
    }, [jobs, skippedJobs, matchByJobId, tierFilter, manualOnlyFilter, sourceFilter, submissionsByJob, sortBy]);

    const handleDiscover = async () => {
        setDiscovering(true);
        setDiscoveryPhase('discovering');
        setMatchingTotal(0);
        setDiscoveryErrors([]);
        setError('');
        setDiscoverySummary(null);
        try {
            const discRes = await discoverJobs();
            const discoveredCount = discRes?.listings?.length ?? 0;
            const failedList = discRes?.errors || [];
            const failedCount = failedList.length;
            setDiscoveryErrors(failedList);

            let matchedCount = 0;
            if (discoveredCount > 0 || (discRes?.persisted ?? 0) > 0) {
                setMatchingTotal(discoveredCount || discRes?.persisted || 0);
                setDiscoveryPhase('matching');
                const matchRes = await runMatching({ minScore: 0 });
                matchedCount = matchRes?.summary?.matched ?? matchRes?.matches?.length ?? 0;
            }

            setHasDiscovered(true);
            if (discoveredCount === 0 && failedCount > 0) {
                setDiscoverySummary({
                    isError: true,
                    text: `Discovery failed across ${failedCount} source(s).`
                });
            } else {
                setDiscoverySummary({
                    isError: false,
                    text: `Discovered ${discoveredCount} jobs (${failedCount} failed sources). Matched ${matchedCount} jobs.`
                });
            }
            await loadPage(1);
        } catch (err) {
            setError(err.response?.data?.message || 'Job discovery failed.');
        } finally {
            setDiscoveryPhase('');
            setDiscovering(false);
        }
    };

    const handleScoreJob = async (jobId) => {
        setScoringJobId(String(jobId));
        setError('');
        try {
            await runMatching({ jobIds: [jobId], minScore: 0 });
            await loadPage(pagination.page || 1);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not score job.');
        } finally {
            setScoringJobId('');
        }
    };

    const handleSkipJob = (jobKey) => {
        setSkippedJobs((prev) => {
            const next = new Set(prev);
            next.add(String(jobKey));
            return next;
        });
    };

    const discoverBtn = (
        <button
            type="button"
            className="button primary-button"
            disabled={discovering}
            onClick={handleDiscover}
        >
            <IconRefresh size={16} /> {discovering ? 'Discovering...' : 'Discover Jobs'}
        </button>
    );

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="JOB DISCOVERY"
                    title="Discovered"
                    accent="Opportunities"
                    subhead="Jobs scored against your profile."
                    action={discoverBtn}
                />

                {discoveryPhase === 'discovering' && (
                    <ProgressCard
                        title="Discovering jobs"
                        message="Discovering jobs from configured sources..."
                        pulsing
                    />
                )}

                {discoveryPhase === 'matching' && (
                    <ProgressCard
                        title={`Matching ${matchingTotal} jobs...`}
                        message="AI is scoring each job and generating explanations..."
                        pulsing
                    />
                )}

                {discoverySummary && (
                    <div
                        className={discoverySummary.isError ? 'warning-banner discovery-banner' : 'surface-card discovery-banner'}
                        role="status"
                    >
                        <span>{discoverySummary.text}</span>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => setDiscoverySummary(null)}
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {!discovering && sourceSummary.length > 0 && (
                    <details className="surface-card sources-panel" open={discoveryErrors.length > 0}>
                        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                            Sources scanned ({sourceSummary.length})
                        </summary>
                        <ul className="sources-list" style={{ marginTop: '0.75rem' }}>
                            {sourceSummary.map((src) => (
                                <li className="sources-row" key={src.name}>
                                    <span className="sources-row__name">
                                        {src.error ? <IconX size={15} /> : <IconCheck size={15} />}
                                        <strong>{src.name}</strong>
                                    </span>
                                    <span className="muted-text">
                                        {src.error ? 'Source unavailable — try again later' : `${src.count} jobs found`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </details>
                )}

                {error && <p className="error-text" role="alert">{error}</p>}

                {loading ? (
                    <div className="jobs-list" role="status" aria-label="Loading jobs">
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                    </div>
                ) : jobs.length === 0 ? (
                    <EmptyState
                        icon={<IconSearch size={26} />}
                        title={hasDiscovered ? 'No jobs found' : 'No jobs discovered yet'}
                        description={
                            hasDiscovered
                                ? 'Discovery ran but found no jobs. Try again or check the source configuration.'
                                : 'No jobs discovered yet. Click Discover Jobs to fetch opportunities.'
                        }
                        ctaLabel="Discover Jobs"
                        onClick={handleDiscover}
                    />
                ) : (
                    <div className="jobs-split">
                        <aside className="surface-card jobs-filters" aria-label="Job filters">
                            <div>
                                <p className="section-label">MATCH TIER</p>
                                <div className="chip-list">
                                    {[
                                        { id: 'all', label: 'All' },
                                        { id: 'good', label: 'Strong' },
                                        { id: 'low', label: 'Low' },
                                        { id: 'weak', label: 'Weak' },
                                        { id: 'unscored', label: 'Unscored' }
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            className={`chip${tierFilter === opt.id ? ' badge-green' : ''}`}
                                            onClick={() => setTierFilter(opt.id)}
                                            style={{ cursor: 'pointer' }}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="badge-row" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
                                    <input
                                        type="checkbox"
                                        checked={manualOnlyFilter}
                                        onChange={(e) => setManualOnlyFilter(e.target.checked)}
                                    />
                                    <span>Manual apply only</span>
                                </label>
                            </div>

                            {sourceSummary.length > 1 && (
                                <div>
                                    <p className="section-label">SOURCE</p>
                                    <div className="chip-list">
                                        <button
                                            type="button"
                                            className={`chip${sourceFilter === 'all' ? ' badge-green' : ''}`}
                                            onClick={() => setSourceFilter('all')}
                                            style={{ cursor: 'pointer' }}
                                        >
                                            All sources
                                        </button>
                                        {sourceSummary.map((src) => (
                                            <button
                                                key={src.name}
                                                type="button"
                                                className={`chip${sourceFilter === src.name ? ' badge-green' : ''}`}
                                                onClick={() => setSourceFilter(src.name)}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                {src.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </aside>

                        <div>
                            <div className="jobs-toolbar">
                                <span className="muted-text">
                                    Showing {visibleSortedJobs.length} of {jobs.length} jobs
                                </span>
                                <label className="badge-row" style={{ fontSize: '0.9rem' }}>
                                    <span className="muted-text">Sort:</span>
                                    <select
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value)}
                                        style={{
                                            background: '#202636',
                                            color: '#f4f6fb',
                                            border: '1px solid #2b3340',
                                            borderRadius: '8px',
                                            padding: '0.35rem 0.6rem'
                                        }}
                                    >
                                        <option value="best">Best match</option>
                                        <option value="newest">Newest</option>
                                    </select>
                                </label>
                            </div>

                            <section className="jobs-list" aria-label="Discovered jobs">
                                {visibleSortedJobs.map((job) => {
                                    const jobKey = String(job._id || job.fingerprint);
                                    const badge = getExtractionBadge(job.skills?.extractionSource);
                                    const sub = submissionsByJob[String(job._id)];
                                    const warning = evaluateManualApplyWarning(job, sub);
                                    const match = matchByJobId.get(String(job._id));
                                    const matchTier = getMatchTier(match);
                                    const locText = [job.location?.city, job.location?.region, job.location?.country]
                                        .filter(Boolean)
                                        .join(', ');

                                    const missingRequired = match?.missingSkills?.required || [];
                                    const displayedMissing = missingRequired.slice(0, 6);
                                    const remainingMissingCount = missingRequired.length - displayedMissing.length;
                                    const missingPreferred = match?.missingSkills?.preferred || [];
                                    const jobSkillsBadge = match?.jobSkillsSource
                                        ? getExtractionBadge(match.jobSkillsSource, JOB_SKILLS_SOURCE_LABELS)
                                        : null;
                                    const companyInitial = (job.company?.name || 'J').trim().charAt(0).toUpperCase();

                                    return (
                                        <article className="surface-card job-card" key={jobKey}>
                                            <div className="job-card__header">
                                                <div className="badge-row" style={{ alignItems: 'flex-start' }}>
                                                    <span className="company-avatar" aria-hidden="true">{companyInitial}</span>
                                                    <div>
                                                        <h2>{job.role?.title}</h2>
                                                        <p className="muted-text">
                                                            {job.company?.name}
                                                            {locText ? ` · ${locText}` : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="badge-row">
                                                    {job.location?.remote && <span className="chip">Remote</span>}
                                                    {job.employmentType && <span className="chip">{job.employmentType}</span>}
                                                    {job.experienceLevel && <span className="chip">{job.experienceLevel}</span>}
                                                    <span
                                                        className={`chip ${badge.className}`}
                                                        title="Explicit means the requirement was stated in the job description. Inferred means the system suggested it from context."
                                                    >
                                                        {badge.label}
                                                    </span>
                                                    {jobSkillsBadge && (
                                                        <span
                                                            className={`chip ${jobSkillsBadge.className}`}
                                                            title="Skill extraction source recorded on the match."
                                                        >
                                                            {jobSkillsBadge.label}
                                                        </span>
                                                    )}
                                                    <span
                                                        className={`match-badge ${matchTier.className}`}
                                                        data-match-tier={matchTier.tier}
                                                        title={matchTier.tooltip}
                                                    >
                                                        {matchTier.label}
                                                    </span>
                                                </div>
                                            </div>

                                            {match && (
                                                <div className="match-details">
                                                    {missingRequired.length > 0 ? (
                                                        <div className="missing-skills-block">
                                                            <span className="muted-text">Missing required skills:</span>
                                                            <div className="chip-list">
                                                                {displayedMissing.map((skill) => (
                                                                    <span className="chip badge-amber" key={skill}>
                                                                        {skill}
                                                                    </span>
                                                                ))}
                                                                {remainingMissingCount > 0 && (
                                                                    <span className="muted-text">
                                                                        and {remainingMissingCount} more
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <p className="good-text">No missing required skills</p>
                                                    )}

                                                    {missingPreferred.length > 0 && (
                                                        <p className="muted-text">
                                                            Missing preferred: {missingPreferred.slice(0, 5).join(', ')}
                                                        </p>
                                                    )}

                                                    {match.explanation && (
                                                        <p className="muted-text match-explanation">{match.explanation}</p>
                                                    )}
                                                </div>
                                            )}

                                            {warning.warn && (
                                                <div className="warning-banner" role="note">
                                                    {warning.message}
                                                </div>
                                            )}

                                            <div className="apply-prompt">
                                                {!match ? (
                                                    <>
                                                        <span className="muted-text">Not scored yet.</span>
                                                        <div className="action-row">
                                                            <button
                                                                type="button"
                                                                className="button primary-button"
                                                                disabled={scoringJobId === String(job._id)}
                                                                onClick={() => handleScoreJob(job._id)}
                                                            >
                                                                {scoringJobId === String(job._id) ? (
                                                                    <>
                                                                        <span className="spinner" aria-hidden="true" /> Scoring...
                                                                    </>
                                                                ) : (
                                                                    'Score this job'
                                                                )}
                                                            </button>
                                                            <a
                                                                className="button secondary-button"
                                                                href={job.applyUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                            >
                                                                Open on {job.company?.name || 'company'} site <IconExternalLink size={14} />
                                                            </a>
                                                        </div>
                                                    </>
                                                ) : match.score < 30 ? (
                                                    <>
                                                        <span className="muted-text">Weak match — not recommended.</span>
                                                        <div className="action-row">
                                                            <Link
                                                                className="button secondary-button"
                                                                to={`/applications/${job._id}`}
                                                            >
                                                                Still review
                                                            </Link>
                                                            <button
                                                                type="button"
                                                                className="button secondary-button"
                                                                onClick={() => handleSkipJob(jobKey)}
                                                            >
                                                                Skip
                                                            </button>
                                                            <a
                                                                className="button secondary-button"
                                                                href={job.applyUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                            >
                                                                Open on {job.company?.name || 'company'} site <IconExternalLink size={14} />
                                                            </a>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <>
                                                        <div className="apply-prompt__copy">
                                                            {match.score < 40 && !warning.warn && (
                                                                <span className="muted-text">Low match — apply with caution. </span>
                                                            )}
                                                            {match.score < 40 && warning.warn && (
                                                                <span className="muted-text">Low match and manual apply required. </span>
                                                            )}
                                                            {match.score >= 40 && warning.warn && (
                                                                <span className="muted-text">This job requires manual apply. </span>
                                                            )}
                                                            <strong>Want to apply?</strong>
                                                        </div>
                                                        <div className="action-row">
                                                            <Link
                                                                className="button primary-button"
                                                                to={`/applications/${job._id}`}
                                                            >
                                                                {warning.warn ? 'Yes, apply manually' : 'Yes, review application'}
                                                            </Link>
                                                            <button
                                                                type="button"
                                                                className="button secondary-button"
                                                                onClick={() => handleSkipJob(jobKey)}
                                                            >
                                                                Skip
                                                            </button>
                                                            <a
                                                                className="button secondary-button"
                                                                href={job.applyUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                            >
                                                                Open on {job.company?.name || 'company'} site <IconExternalLink size={14} />
                                                            </a>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </article>
                                    );
                                })}
                            </section>
                        </div>
                    </div>
                )}

                {pagination.totalPages > 1 && (
                    <nav className="pagination-row" aria-label="Jobs pagination">
                        <button
                            type="button"
                            className="button secondary-button"
                            disabled={pagination.page <= 1}
                            onClick={() => loadPage(pagination.page - 1)}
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
                            onClick={() => loadPage(pagination.page + 1)}
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </main>
    );
}

export default JobsPage;
