const mongoose = require('mongoose');

const jobMatchSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
        required: true,
        index: true
    },
    jobId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'JobListing',
        required: true
    },
    score: {
        type: Number,
        required: true,
        min: 0,
        max: 100
    },
    scoreBreakdown: {
        skills: { type: Number, required: true },
        experience: { type: Number, required: true },
        location: { type: Number, required: true },
        preferences: { type: Number, default: 0 },
        notes: { type: [String], default: [] }
    },
    weights: {
        skills: { type: Number, required: true },
        experience: { type: Number, required: true },
        location: { type: Number, required: true },
        preferences: { type: Number, required: true }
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
    metadata: {
        computedAt: { type: String, required: true },
        scoringVersion: { type: String, required: true }
    }
}, {
    timestamps: true
});

jobMatchSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const JobMatchModel = mongoose.model('JobMatch', jobMatchSchema);

module.exports = JobMatchModel;
