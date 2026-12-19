const mongoose = require('mongoose');

const applicationDraftSchema = new mongoose.Schema({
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
    matchId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'JobMatch'
    },
    tailoredResumeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'TailoredResume'
    },
    targetRole: {
        title: { type: String, required: true },
        company: { type: String, required: true }
    },
    coverLetter: {
        greeting: { type: String, required: true },
        body: { type: [String], required: true },
        closing: { type: String, required: true },
        signature: { type: String, required: true },
        wordCount: { type: Number, required: true },
        removedContent: { type: [String], default: [] },
        groundingNotes: { type: [String], default: [] }
    },
    questions: {
        type: [mongoose.Schema.Types.Mixed],
        default: []
    },
    formFieldMapping: {
        type: [mongoose.Schema.Types.Mixed],
        default: []
    },
    userInputRequired: {
        type: [mongoose.Schema.Types.Mixed],
        default: []
    },
    status: {
        type: String,
        enum: ['draft', 'ready_for_review', 'ready_to_submit'],
        default: 'draft'
    },
    metadata: {
        generatedAt: { type: String, required: true },
        preparationVersion: { type: String, required: true },
        jobSkillsSource: { type: String, enum: ['deterministic', 'gemini', 'mixed'] },
        matchScore: { type: Number }
    }
}, {
    timestamps: true
});

applicationDraftSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const ApplicationDraftModel = mongoose.model('ApplicationDraft', applicationDraftSchema);

module.exports = ApplicationDraftModel;
