const mongoose = require('mongoose');

const tailoredResumeSchema = new mongoose.Schema({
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
    targetRole: {
        title: { type: String, required: true },
        company: { type: String, required: true }
    },
    contact: {
        fullName: { type: String, default: null },
        email: { type: String, default: null },
        phone: { type: String, default: null },
        location: { type: String, default: null },
        links: { type: [String], default: [] }
    },
    summary: { type: String, default: '' },
    skills: {
        technical: { type: [String], default: [] },
        soft: { type: [String], default: [] },
        tools: { type: [String], default: [] },
        languages: { type: [String], default: [] }
    },
    experience: { type: [mongoose.Schema.Types.Mixed], default: [] },
    education: { type: [mongoose.Schema.Types.Mixed], default: [] },
    projects: { type: [mongoose.Schema.Types.Mixed], default: [] },
    certifications: { type: [String], default: [] },
    achievements: { type: [String], default: [] },
    removedContent: { type: [String], default: [] },
    metadata: {
        generatedAt: { type: String, required: true },
        optimizationVersion: { type: String, required: true },
        sourceMatchScore: { type: Number },
        jobSkillsSource: { type: String, enum: ['deterministic', 'gemini', 'mixed'] }
    },
    pdf: {
        storage: { type: String, enum: ['local', 's3'] },
        path: { type: String },
        key: { type: String },
        bytes: { type: Number },
        generatedAt: { type: String }
    }
}, {
    timestamps: true
});

tailoredResumeSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const TailoredResumeModel = mongoose.model('TailoredResume', tailoredResumeSchema);

module.exports = TailoredResumeModel;
