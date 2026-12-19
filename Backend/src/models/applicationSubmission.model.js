const mongoose = require('mongoose');

const screenshotSchema = new mongoose.Schema({
    stage: { type: String, required: true },
    path: { type: String, required: true },
    capturedAt: { type: String, required: true }
}, { _id: false });

const applicationSubmissionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
        required: true
    },
    jobId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'JobListing',
        required: true
    },
    applicationDraftId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ApplicationDraft'
    },
    tailoredResumeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'TailoredResume'
    },
    applyUrl: {
        type: String,
        required: true
    },
    ats: {
        type: String,
        enum: ['greenhouse', 'lever', 'workday', 'ashby', 'smartrecruiters', 'generic', 'unknown'],
        default: 'unknown'
    },
    status: {
        type: String,
        enum: [
            'pending',
            'in_progress',
            'manual_action_required',
            'awaiting_approval',
            'approved',
            'submitting',
            'submitted',
            'failed',
            'aborted'
        ],
        default: 'pending'
    },
    attemptNumber: {
        type: Number,
        required: true,
        default: 1
    },
    approvalToken: {
        type: String,
        default: null
    },
    approvalTokenExpiresAt: {
        type: Date,
        default: null
    },
    filledFields: { type: [String], default: [] },
    unfilledFields: { type: [String], default: [] },
    screenshots: { type: [screenshotSchema], default: [] },
    submission: {
        confirmationId: { type: String },
        confirmationUrl: { type: String },
        confirmationText: { type: String },
        submittedAt: { type: String }
    },
    detection: {
        captcha: { type: Boolean, default: false },
        otp: { type: Boolean, default: false },
        loginWall: { type: Boolean, default: false },
        twoFactor: { type: Boolean, default: false },
        antiBot: { type: Boolean, default: false },
        detail: { type: String }
    },
    error: {
        stage: { type: String },
        message: { type: String },
        code: { type: String }
    },
    metadata: {
        startedAt: { type: String },
        finishedAt: { type: String },
        playwrightVersion: { type: String },
        adapterVersion: { type: String }
    }
}, {
    timestamps: true
});

applicationSubmissionSchema.index({ userId: 1, jobId: 1, attemptNumber: 1 }, { unique: true });

// Hard DB-level duplicate-submission prevention: only one submitted record per (userId, jobId)
applicationSubmissionSchema.index(
    { userId: 1, jobId: 1 },
    {
        unique: true,
        partialFilterExpression: { status: 'submitted' }
    }
);

const ApplicationSubmissionModel = mongoose.model('ApplicationSubmission', applicationSubmissionSchema);

module.exports = ApplicationSubmissionModel;
