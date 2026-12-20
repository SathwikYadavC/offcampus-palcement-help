import { describe, it, expect } from 'vitest';
import {
    WORKFLOW_STEP_LABELS,
    getLabel
} from '../src/features/shared/labels.js';

describe('labels translation layer', () => {
    it('translates workflow steps into human labels', () => {
        expect(getLabel(WORKFLOW_STEP_LABELS, 'resume_intelligence')).toBe('Analyzing resume');
    });

    it('returns a friendly fallback for unknown keys', () => {
        expect(getLabel(WORKFLOW_STEP_LABELS, 'SOME_UNKNOWN_CODE', 'Friendly fallback')).toBe('Friendly fallback');
    });
});
