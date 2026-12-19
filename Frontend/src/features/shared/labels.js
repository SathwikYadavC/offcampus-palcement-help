export const MATCH_TIER_LABELS = {
    good: 'Strong match',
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

export const SUBMISSION_STATUS_LABELS = {
    pending: 'Preparing',
    in_progress: 'Filling form',
    manual_action_required: 'Manual apply required',
    awaiting_approval: 'Waiting for your approval',
    approved: 'Approved — submitting',
    submitting: 'Submitting',
    submitted: 'Submitted',
    failed: 'Submission failed — verify manually',
    aborted: 'Cancelled'
};

export const SUBMISSION_ERROR_LABELS = {
    SUBMISSION_UNVERIFIED: 'We could not confirm the submission — please verify on the company site.',
    DUPLICATE_SUBMISSION: 'You have already submitted an application to this job.',
    APPROVAL_REQUIRED: 'Your approval token has expired. Please review and approve again.',
    SAFETY_BLOCK: 'This site requires manual action (CAPTCHA, login, or bot protection).',
    NO_SUBMISSION_BUTTON: 'The submit button could not be located. Please apply manually.',
    INCOMPLETE_DRAFT: 'Some questions still need your answers before submission.',
    UNSUPPORTED_ATS: 'This job portal requires manual application on the company site.',
    MANUAL_ACTION_REQUIRED: 'Manual action is required on the company portal.',
    WORKFLOW_ERROR: 'The workflow encountered an unexpected error. Please try again.'
};

export const DETECTION_BLOCKER_LABELS = {
    captcha: 'CAPTCHA challenge',
    otp: 'Verification code required',
    loginWall: 'Login required',
    twoFactor: 'Two-factor authentication',
    antiBot: 'Bot protection'
};

export const ANSWER_SOURCE_LABELS = {
    profile: 'From your profile',
    llm: 'AI-generated',
    user: 'Your answer'
};

export const QUESTION_STATUS_LABELS = {
    answered: 'Answered',
    requires_user_input: 'Needs your input',
    not_applicable: 'Not applicable'
};

export const FORM_FIELD_SOURCE_LABELS = {
    profile: 'From your profile',
    tailored_resume: 'From tailored resume',
    user: 'Your answer',
    requires_user_input: 'Needs your input'
};

export const DRAFT_STATUS_LABELS = {
    draft: 'Needs answers',
    ready_for_review: 'Ready for review'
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
    submission_approval: 'Waiting for submission approval',
    ready_to_submit: 'Ready to submit',
    completed: 'Completed',
    error: 'Something went wrong'
};

export const WORKFLOW_STATUS_LABELS = {
    running: 'In progress',
    awaiting_user_input: 'Needs your input',
    awaiting_approval: 'Waiting for approval',
    completed: 'Completed',
    error: 'Failed'
};

export const STEP_EXECUTION_STATUS_LABELS = {
    succeeded: 'Done',
    failed: 'Failed',
    skipped: 'Skipped',
    running: 'In progress',
    pending: 'Pending'
};

export const EXPLANATION_SOURCE_LABELS = {
    gemini: 'AI-generated',
    fallback: 'Auto-generated'
};

export const SCREENSHOT_STAGE_LABELS = {
    fill: 'Filled form',
    pre_submit: 'Before submit',
    post_submit: 'After submit',
    submitted: 'Submitted',
    safety_block: 'Safety check',
    unsupported_ats: 'Manual portal',
    manual_action: 'Manual action'
};

export const ATS_LABELS = {
    greenhouse: 'Greenhouse',
    lever: 'Lever',
    workday: 'Workday',
    ashby: 'Ashby',
    smartrecruiters: 'SmartRecruiters',
    generic: 'Standard form',
    unknown: 'Unrecognized portal'
};

export function getLabel(map, key, fallback = 'Unknown') {
    if (!key || !map) return fallback;
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;
}

export function getErrorLabel(code, fallback = 'An unexpected error occurred. Please try again.') {
    return getLabel(SUBMISSION_ERROR_LABELS, code, fallback);
}
