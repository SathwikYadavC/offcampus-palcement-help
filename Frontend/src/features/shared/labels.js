export const MATCH_TIER_LABELS = {
    good: 'Strong match',
    moderate: 'Moderate match',
    low: 'Low match — apply with caution',
    weak: 'Weak match — not recommended',
    unscored: 'Not scored yet'
};

export const SKILLS_EXTRACTION_SOURCE_LABELS = {
    deterministic: 'Explicitly required',
    gemini: 'Inferred from description',
    mixed: 'Mixed — partly inferred'
};

export const JOB_SKILLS_SOURCE_LABELS = {
    deterministic: 'Required skills are explicitly stated',
    gemini: 'Required skills were inferred from context',
    mixed: 'Required skills partly inferred'
};

export const WORKFLOW_STEP_LABELS = {
    init: 'Starting up',
    resume_intelligence: 'Analyzing resume',
    job_discovery: 'Discovering jobs',
    job_matching: 'Matching jobs',
    resume_optimization: 'Tailoring resume',
    application_preparation: 'Preparing application',
    user_input: 'Waiting for your answers',
    human_approval: 'Waiting for your approval',
    completed: 'Completed',
    error: 'Something went wrong'
};

export const MANUAL_APPLY_LABELS = {
    eyebrow: 'MANUAL APPLY',
    title: 'Apply to any job URL',
    subhead: 'Paste a job link from MyInternships.in, Naukri, LinkedIn, or any company site. We tailor your resume — you submit on the site yourself.',
    urlError: 'Enter a complete http:// or https:// job URL.',
    discoveryError: 'We could not read that job URL. Make sure the page is publicly accessible and contains a job description.',
    tailorButton: 'Tailor resume for this job',
    downloadButton: 'Download tailored resume PDF'
};

export const LOCATION_FILTER_LABELS = {
    all: 'All',
    remote: 'Remote',
    profile: 'My location',
    custom: 'Custom'
};

export const APPLIED_JOB_LABELS = {
    closing_soon: 'Closing soon',
    expired: 'Expired',
    open: 'Open'
};

export const THRESHOLD_LABELS = {
    showAll: 'Show all',
    hideBelowThreshold: 'Hide below threshold',
    aiDisclaimer: 'These links are AI-suggested. Verify each job is still open before applying.'
};

export function getLabel(map, key, fallback = 'Unknown') {
    if (!key || !map) return fallback;
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;
}
