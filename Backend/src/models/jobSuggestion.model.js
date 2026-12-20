const mongoose = require('mongoose');

const jobSuggestionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
        required: true,
        index: true
    },
    jobId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'JobListing',
        required: true,
        index: true
    },
    score: {
        type: Number,
        required: true,
        min: 0,
        max: 100,
        index: true
    },
    scoreBreakdown: {
        skills: { type: Number, required: true },
        experience: { type: Number, required: true },
        location: { type: Number, required: true },
        preferences: { type: Number, default: 0 },
        notes: { type: [String], default: [] }
    },
    matchingSkills: {
        required: { type: [String], default: [] },
        preferred: { type: [String], default: [] }
    },
    missingSkills: {
        required: { type: [String], default: [] },
        preferred: { type: [String], default: [] }
    },
    explanation: {
        type: String,
        required: true
    },
    explanationSource: {
        type: String,
        enum: ['gemini', 'fallback'],
        required: true
    },
    jobSkillsSource: {
        type: String,
        enum: ['deterministic', 'gemini', 'mixed'],
        required: true
    },
    source: {
        type: String,
        enum: ['whatsapp_official'],
        default: 'whatsapp_official'
    },
    status: {
        type: String,
        enum: ['new', 'sent', 'dismissed'],
        default: 'new',
        index: true
    },
    sourceMessage: {
        type: String,
        default: ''
    },
    metadata: {
        computedAt: { type: String, required: true },
        scoringVersion: { type: String, required: true }
    }
}, {
    timestamps: true
});

jobSuggestionSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const JobSuggestionModel = mongoose.model('JobSuggestion', jobSuggestionSchema);

module.exports = JobSuggestionModel;
