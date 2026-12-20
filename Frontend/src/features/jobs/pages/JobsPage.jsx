import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { discoverJobs, listJobs } from '../services/jobs.api.js';
import { findJobLinks } from '../../job-finder/services/jobFinder.api.js';
import { listMatches, runMatching } from '../../matching/services/matching.api.js';
import { getCandidateProfile } from '../../resume-intelligence/services/resumeIntelligence.api.js';
import { listAppliedJobs, markJobApplied } from '../../applications/services/appliedJobs.api.js';
import { generateTailoredResume } from '../../resumes/services/resumes.api.js';
import ProgressCard from '../../../components/ProgressCard.jsx';
import SectionHeader from '../../../components/SectionHeader.jsx';
import SkeletonCard from '../../../components/SkeletonCard.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { IconCheck, IconExternalLink, IconSearch, IconX } from '../../../components/icons.jsx';
import {
    JOB_SKILLS_SOURCE_LABELS,
    MATCH_TIER_LABELS,
    SKILLS_EXTRACTION_SOURCE_LABELS,
    LOCATION_FILTER_LABELS,
    THRESHOLD_LABELS,
    getLabel
} from '../../shared/labels.js';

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
    if (match.score >= 70) {
        return {
            tier: 'good',
            className: 'chip badge-green',
            label: `${match.score}% match`,
            tooltip: getLabel(MATCH_TIER_LABELS, 'good')
        };
    }
    if (match.score >= 40) {
        return {
            tier: 'moderate',
            className: 'chip badge-amber',
            label: `${match.score}% match`,
            tooltip: getLabel(MATCH_TIER_LABELS, 'moderate')
        };
    }
    if (match.score >= 20) {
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

export function meetsMatchThreshold(_job, match) {
    if (!match) return false;
    if (match.score >= 70) return true;
    const missing = match.missingSkills?.required ?? [];
    if (missing.length === 0) return true;
    return false;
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
    const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [findingJobs, setFindingJobs] = useState(false);
    const [finderPhase, setFinderPhase] = useState('');
    const [matchingTotal, setMatchingTotal] = useState(0);
    const [scoringJobId, setScoringJobId] = useState('');
    const [hasSearched, setHasSearched] = useState(false);
    const [finderSummary, setFinderSummary] = useState(null);
    const [tierFilter, setTierFilter] = useState('all');
    const [showAllJobs, setShowAllJobs] = useState(false);
    const [sortBy, setSortBy] = useState('best');
    const [error, setError] = useState('');
    const [preferredLocation, setPreferredLocation] = useState(null);
    const [targetRole, setTargetRole] = useState('');
    const [targetRoleMissing, setTargetRoleMissing] = useState(false);
    const [locationFilter, setLocationFilter] = useState('all');
    const [customLocation, setCustomLocation] = useState('');
    const [appliedByJobId, setAppliedByJobId] = useState({});
    const [tailoringJobId, setTailoringJobId] = useState('');
    const [tailoredJobIds, setTailoredJobIds] = useState({});
    const [markingJobId, setMarkingJobId] = useState('');

    const loadPage = async (pageNum) => {
        setLoading(true);
        setError('');
        try {
            const [jobsRes, matchesRes, profileRes, appliedRes] = await Promise.all([
                listJobs({ page: pageNum, limit: 10 }),
                listMatches({ limit: 200 }).catch(() => ({ matches: [] })),
                getCandidateProfile().catch(() => null),
                listAppliedJobs({ limit: 200 }).catch(() => ({ items: [] }))
            ]);

            setJobs(jobsRes?.jobs || []);
            setMatches(matchesRes?.matches || []);
            setPagination(jobsRes?.pagination || { page: pageNum, limit: 10, total: 0, totalPages: 1 });
            setPreferredLocation(profileRes?.data?.candidateProfile?.preferredLocation || null);
            const resolvedRole = jobsRes?.targetRole
                || profileRes?.data?.candidateProfile?.targetJobProfiles?.find((t) => t?.targetTitle?.trim())?.targetTitle?.trim()
                || '';
            setTargetRole(resolvedRole);
            setTargetRoleMissing(Boolean(jobsRes?.targetRoleMissing));
            const appliedMap = {};
            for (const item of appliedRes?.items || []) {
                const key = String(item.jobId?._id || item.jobId);
                if (key) {
                    appliedMap[key] = item.appliedAt || new Date().toISOString();
                }
            }
            setAppliedByJobId(appliedMap);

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

    const filteredBeforeThreshold = useMemo(() => {
        return jobs.filter((job) => {
            const match = matchByJobId.get(String(job._id));
            const tier = getMatchTier(match).tier;
            if (tierFilter !== 'all' && tier !== tierFilter) return false;
            if (locationFilter === 'remote' && !job.location?.remote) return false;
            if (locationFilter === 'profile' && preferredLocation) {
                const jobLocation = [job.location?.city, job.location?.country]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                const preferred = [preferredLocation.city, preferredLocation.country]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (preferred && !jobLocation.includes(preferredLocation.city?.toLowerCase()) &&
                    !jobLocation.includes(preferredLocation.country?.toLowerCase())) return false;
            }
            if (locationFilter === 'custom' && customLocation.trim()) {
                const haystack = [
                    job.location?.city,
                    job.location?.region,
                    job.location?.country
                ].filter(Boolean).join(' ').toLowerCase();
                if (!haystack.includes(customLocation.trim().toLowerCase())) return false;
            }
            return true;
        });
    }, [jobs, matchByJobId, tierFilter, preferredLocation, locationFilter, customLocation]);

    const hiddenBelowThresholdCount = useMemo(() => {
        return filteredBeforeThreshold.filter((job) => {
            const match = matchByJobId.get(String(job._id));
            return !meetsMatchThreshold(job, match);
        }).length;
    }, [filteredBeforeThreshold, matchByJobId]);

    const visibleSortedJobs = useMemo(() => {
        return filteredBeforeThreshold
            .filter((job) => {
                if (showAllJobs) return true;
                const match = matchByJobId.get(String(job._id));
                return meetsMatchThreshold(job, match);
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
    }, [filteredBeforeThreshold, showAllJobs, matchByJobId, sortBy]);

    const handleFindJobs = async () => {
        setFindingJobs(true);
        setFinderPhase('finding');
        setMatchingTotal(0);
        setError('');
        setFinderSummary(null);
        try {
            const foundRes = await findJobLinks({});
            const foundItems = Array.isArray(foundRes?.jobs) ? foundRes.jobs : [];
            setHasSearched(true);

            if (foundItems.length === 0) {
                setFinderSummary({
                    isError: false,
                    text: 'No jobs found for your current search preferences. Try expanding your preferred locations or target job titles.'
                });
                await loadPage(1);
                return;
            }

            // If backend already persisted & matched the listings (Phase 15 pipeline), refresh directly
            const alreadyPersisted = foundItems.every((item) => Boolean(item?._id));
            if (alreadyPersisted) {
                const matchedCount = foundRes?.matched ?? foundItems.length;
                const failedSources = foundRes?.diagnostics?.failedSources || [];
                const failedNote = failedSources.length > 0
                    ? ` (${failedSources.length} source(s) unavailable)`
                    : '';
                setFinderSummary({
                    isError: false,
                    text: `Found ${foundItems.length} jobs and matched ${matchedCount}.${failedNote}`
                });
                await loadPage(1);
                return;
            }

            let failedCount = 0;
            const discoveredListings = [];
            for (const link of foundItems) {
                if (!link?.url) {
                    failedCount += 1;
                    continue;
                }
                try {
                    const discRes = await discoverJobs({ sources: [{ type: 'url', url: link.url }] });
                    const items = Array.isArray(discRes?.listings) ? discRes.listings : [];
                    if (items.length === 0) {
                        failedCount += 1;
                    } else {
                        discoveredListings.push(...items);
                    }
                } catch {
                    failedCount += 1;
                }
            }

            let matchedCount = 0;
            if (discoveredListings.length > 0) {
                setMatchingTotal(discoveredListings.length);
                setFinderPhase('matching');
                const ids = discoveredListings.map((l) => l._id).filter(Boolean);
                const matchRes = await runMatching(ids.length > 0 ? { jobIds: ids, minScore: 0 } : { minScore: 0 });
                matchedCount = matchRes?.summary?.matched ?? matchRes?.matches?.length ?? 0;
            }

            const failedNote = failedCount > 0 ? ` ${failedCount} links could not be fetched.` : '';
            setFinderSummary({
                isError: discoveredListings.length === 0 && failedCount > 0,
                text: `Found ${discoveredListings.length} jobs and matched ${matchedCount}.${failedNote}`
            });
            await loadPage(1);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not find jobs for your profile.');
        } finally {
            setFinderPhase('');
            setFindingJobs(false);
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

    const handleTailorResume = async (jobId) => {
        const id = String(jobId);
        setTailoringJobId(id);
        setError('');
        try {
            if (!matchByJobId.get(id)) {
                await runMatching({ jobIds: [jobId], minScore: 0 });
                const refreshed = await listMatches({ limit: 200 }).catch(() => null);
                if (refreshed?.matches) {
                    setMatches(refreshed.matches);
                }
            }
            await generateTailoredResume(jobId);
            setTailoredJobIds((prev) => ({ ...prev, [id]: true }));
        } catch (err) {
            setError(err.response?.data?.message || 'Could not tailor resume.');
        } finally {
            setTailoringJobId('');
        }
    };

    const handleMarkApplied = async (job) => {
        const id = String(job._id);
        setMarkingJobId(id);
        setError('');
        try {
            const res = await markJobApplied({
                jobId: job._id,
                deadlineAt: job.deadlineAt,
                source: deriveSourceLabel(job.source),
                applyUrl: job.applyUrl
            });
            setAppliedByJobId((prev) => ({
                ...prev,
                [id]: res?.appliedJob?.appliedAt || new Date().toISOString()
            }));
        } catch (err) {
            setError(err.response?.data?.message || 'Could not mark job as applied.');
        } finally {
            setMarkingJobId('');
        }
    };

    const clearJobFilters = () => {
        setTierFilter('all');
        setLocationFilter('all');
        setCustomLocation('');
        setShowAllJobs(false);
    };

    const findJobsBtn = (
        <button
            type="button"
            className="button primary-button"
            disabled={findingJobs}
            onClick={handleFindJobs}
        >
            <IconSearch size={16} /> {findingJobs ? 'Finding jobs...' : 'Find jobs for my profile'}
        </button>
    );

    return (
        <main className="applymate-page">
            <div className="page-shell">
                <SectionHeader
                    eyebrow="JOB DISCOVERY"
                    title="Discovered"
                    accent="Opportunities"
                    subhead={targetRole
                        ? `Target Role: ${targetRole}`
                        : 'Configure your Expected Job Role to see targeted opportunities.'}
                    action={findJobsBtn}
                />

                <p className="muted-text" style={{ marginBottom: '1rem' }}>
                    {THRESHOLD_LABELS.aiDisclaimer}
                </p>

                {finderPhase === 'finding' && (
                    <ProgressCard
                        title="Finding jobs"
                        message="Finding jobs for your profile..."
                        pulsing
                    />
                )}

                {finderPhase === 'matching' && (
                    <ProgressCard
                        title={`Matching ${matchingTotal} jobs...`}
                        message="AI is scoring each job and generating explanations..."
                        pulsing
                    />
                )}

                {finderSummary && (
                    <div
                        className={finderSummary.isError ? 'warning-banner discovery-banner' : 'surface-card discovery-banner'}
                        role="status"
                    >
                        <span>{finderSummary.text}</span>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => setFinderSummary(null)}
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {error && <p className="error-text" role="alert">{error}</p>}

                {loading ? (
                    <div className="jobs-list" role="status" aria-label="Loading jobs">
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                        <SkeletonCard lines={3} />
                    </div>
                ) : targetRoleMissing ? (
                    <EmptyState
                        icon={<IconSearch size={26} />}
                        title="Set your Expected Job Role"
                        description="Please configure your desired job role in your Target Job Profile before searching for jobs."
                        ctaLabel="Go to Dashboard"
                        ctaTo="/dashboard"
                    />
                ) : jobs.length === 0 ? (
                    hasSearched ? (
                        <EmptyState
                            icon={<IconSearch size={26} />}
                            title={targetRole
                                ? `No jobs found for ${targetRole} right now.`
                                : 'No jobs found for your current search preferences'}
                            description={targetRole
                                ? `No working job sources returned matching ${targetRole} listings. Try again shortly.`
                                : 'No working job sources returned matching results. Try expanding your preferred locations or target job titles, or try again.'}
                            ctaLabel="Try again"
                            onClick={handleFindJobs}
                        />
                    ) : (
                        <EmptyState
                            icon={<IconSearch size={26} />}
                            title={targetRole ? `No ${targetRole} jobs discovered yet` : 'No jobs discovered yet'}
                            description={targetRole
                                ? `Click Find jobs for my profile to search for ${targetRole} opportunities.`
                                : 'Click Find jobs for my profile to discover opportunities tailored to your Target Job Profile.'}
                            ctaLabel="Find jobs for my profile"
                            onClick={handleFindJobs}
                        />
                    )
                ) : (
                    <div className="jobs-split">
                        <aside className="surface-card jobs-filters" aria-label="Job filters">
                            <div>
                                <p className="section-label">MATCH TIER</p>
                                <div className="chip-list">
                                    {[
                                        { id: 'all', label: 'All' },
                                        { id: 'good', label: 'Strong' },
                                        { id: 'moderate', label: 'Moderate' },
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
                                <p className="section-label">LOCATION</p>
                                <div className="chip-list">
                                    {[
                                        { id: 'all', label: LOCATION_FILTER_LABELS.all },
                                        { id: 'remote', label: LOCATION_FILTER_LABELS.remote },
                                        ...(preferredLocation ? [{ id: 'profile', label: LOCATION_FILTER_LABELS.profile }] : []),
                                        { id: 'custom', label: LOCATION_FILTER_LABELS.custom }
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            className={`chip${locationFilter === opt.id ? ' badge-green' : ''}`}
                                            onClick={() => setLocationFilter(opt.id)}
                                            style={{ cursor: 'pointer' }}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                                {locationFilter === 'custom' && (
                                    <div className="form-field" style={{ marginTop: '0.65rem' }}>
                                        <label className="form-label" htmlFor="custom-job-location">Custom location</label>
                                        <div className="badge-row">
                                            <input
                                                id="custom-job-location"
                                                aria-label="Custom location"
                                                className="form-input"
                                                value={customLocation}
                                                onChange={(e) => setCustomLocation(e.target.value)}
                                                placeholder="Country or city..."
                                                style={{ height: '36px', padding: '0 0.75rem' }}
                                            />
                                            {customLocation && (
                                                <button
                                                    type="button"
                                                    className="button secondary-button"
                                                    aria-label="Clear custom location"
                                                    onClick={() => setCustomLocation('')}
                                                >
                                                    <IconX size={15} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </aside>

                        <div className="jobs-results">
                            <div className="jobs-toolbar">
                                <span className="muted-text">
                                    Showing {visibleSortedJobs.length} of {jobs.length} jobs
                                </span>
                                {hiddenBelowThresholdCount > 0 && (
                                    <span className="badge-row">
                                        <span className="muted-text">
                                            {hiddenBelowThresholdCount} {hiddenBelowThresholdCount === 1 ? 'job' : 'jobs'} hidden below 70% match.
                                        </span>
                                        <button
                                            type="button"
                                            className="button secondary-button"
                                            onClick={() => setShowAllJobs((prev) => !prev)}
                                        >
                                            {showAllJobs ? THRESHOLD_LABELS.hideBelowThreshold : THRESHOLD_LABELS.showAll}
                                        </button>
                                    </span>
                                )}
                                <label className="badge-row" style={{ fontSize: '0.9rem' }}>
                                    <span className="muted-text">Sort:</span>
                                    <select
                                        className="form-input form-select"
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value)}
                                        style={{ width: 'auto', minHeight: '36px', height: '36px', padding: '0 0.65rem' }}
                                    >
                                        <option value="best">Best match</option>
                                        <option value="newest">Newest</option>
                                    </select>
                                </label>
                            </div>

                            <section className="jobs-list" aria-label="Discovered jobs">
                                {visibleSortedJobs.length === 0 ? (
                                    <div className="surface-card" role="status">
                                        <p>
                                            {locationFilter === 'custom' && customLocation.trim()
                                                ? `No jobs available for '${customLocation.trim()}'.`
                                                : 'No jobs match your current filters.'}
                                        </p>
                                        <button
                                            type="button"
                                            className="button secondary-button"
                                            onClick={clearJobFilters}
                                        >
                                            Clear filters
                                        </button>
                                    </div>
                                ) : visibleSortedJobs.map((job) => {
                                    const jobKey = String(job._id || job.fingerprint);
                                    const badge = getExtractionBadge(job.skills?.extractionSource);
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
                                    const appliedAt = appliedByJobId[String(job._id)];
                                    const isClosingSoon = Boolean(
                                        job.deadlineAt
                                        && new Date(job.deadlineAt).getTime() - Date.now() < 48 * 60 * 60 * 1000
                                        && new Date(job.deadlineAt).getTime() > Date.now()
                                    );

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
                                                        {job.deadlineAt && (
                                                            <p className="muted-text">
                                                                Closes {new Date(job.deadlineAt).toLocaleDateString()}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="badge-row">
                                                    {job.source?.name && <span className="chip">{job.source.name}</span>}
                                                    {isClosingSoon && <span className="chip badge-red">Closing soon</span>}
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

                                            <div className="action-row">
                                                <button
                                                    type="button"
                                                    className="button primary-button"
                                                    disabled={tailoringJobId === String(job._id)}
                                                    onClick={() => handleTailorResume(job._id)}
                                                >
                                                    {tailoringJobId === String(job._id) ? (
                                                        <>
                                                            <span className="spinner" aria-hidden="true" /> Tailoring resume...
                                                        </>
                                                    ) : (
                                                        'Tailor Resume'
                                                    )}
                                                </button>
                                                {appliedAt ? (
                                                    <span className="chip badge-green">
                                                        <IconCheck size={14} /> Applied on {new Date(appliedAt).toLocaleDateString()}
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="button secondary-button"
                                                        disabled={markingJobId === String(job._id)}
                                                        onClick={() => handleMarkApplied(job)}
                                                    >
                                                        {markingJobId === String(job._id) ? 'Marking...' : 'Mark as Applied'}
                                                    </button>
                                                )}
                                                {!match && (
                                                    <button
                                                        type="button"
                                                        className="button secondary-button"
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
                                                )}
                                                <a
                                                    className="button secondary-button"
                                                    href={job.applyUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    Open job <IconExternalLink size={14} />
                                                </a>
                                            </div>
                                            {tailoredJobIds[String(job._id)] && (
                                                <div className="badge-row" style={{ marginTop: '0.5rem' }}>
                                                    <Link className="chip badge-green" to="/resumes">
                                                        Resume ready — go to My Resumes
                                                    </Link>
                                                </div>
                                            )}
                                        </article>
                                    );
                                })}
                            </section>
                        </div>
                    </div>
                )}

                {visibleSortedJobs.length > 0 && pagination.totalPages > 1 && (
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
