import { describe, it, expect } from 'vitest';
import {
    SUBMISSION_ERROR_LABELS,
    SUBMISSION_STATUS_LABELS,
    WORKFLOW_STEP_LABELS,
    getErrorLabel,
    getLabel
} from '../src/features/shared/labels.js';

describe('labels translation layer', () => {
    it('translates representative workflow, submission, and error codes into human labels', () => {
        expect(getLabel(WORKFLOW_STEP_LABELS, 'resume_intelligence')).toBe('Analyzing resume');
        expect(getLabel(SUBMISSION_STATUS_LABELS, 'submitted')).toBe('Submitted');
        expect(getLabel(SUBMISSION_STATUS_LABELS, 'manual_action_required')).toBe('Manual apply required');
        expect(SUBMISSION_ERROR_LABELS.SUBMISSION_UNVERIFIED).toMatch(/could not confirm/i);
        expect(SUBMISSION_ERROR_LABELS.SUBMISSION_UNVERIFIED).not.toContain('SUBMISSION_UNVERIFIED');
    });

    it('returns friendly fallback for unknown keys and error codes', () => {
        expect(getLabel(SUBMISSION_ERROR_LABELS, 'SOME_UNKNOWN_CODE', 'Friendly fallback')).toBe('Friendly fallback');
        expect(getErrorLabel('SOME_UNKNOWN_CODE')).toBe('An unexpected error occurred. Please try again.');
        expect(getErrorLabel(undefined)).toBe('An unexpected error occurred. Please try again.');
    });
});
