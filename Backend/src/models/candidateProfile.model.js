const mongoose = require('mongoose');

const experienceSchema = new mongoose.Schema({
    company: { type: String, required: true, trim: true },
    role: { type: String, required: true, trim: true },
    startDate: { type: String, default: null },
    endDate: { type: String, default: null },
    description: { type: [String], default: [] },
    technologies: { type: [String], default: [] }
}, { _id: false });

const educationSchema = new mongoose.Schema({
    institution: { type: String, required: true, trim: true },
    degree: { type: String, required: true, trim: true },
    fieldOfStudy: { type: String, default: null },
    startYear: { type: mongoose.Schema.Types.Mixed, default: null },
    graduationYear: { type: mongoose.Schema.Types.Mixed, default: null },
    grade: { type: String, default: null }
}, { _id: false });

const projectSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    technologies: { type: [String], default: [] },
    url: { type: String, default: null }
}, { _id: false });

const profileConflictSchema = new mongoose.Schema({
    field: { type: String, required: true },
    verifiedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    extractedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    detectedAt: { type: Date, default: Date.now }
}, { _id: false });

const preferredLocationSchema = new mongoose.Schema({
    country: { type: String, default: null, trim: true },
    city: { type: String, default: null, trim: true },
    remoteOnly: { type: Boolean, default: false }
}, { _id: false });

const candidateProfileSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
        required: true,
        unique: true
    },
    personalInfo: {
        fullName: { type: String, default: null },
        email: { type: String, default: null },
        phone: { type: String, default: null },
        location: { type: String, default: null },
        linkedin: { type: String, default: null },
        github: { type: String, default: null },
        portfolio: { type: String, default: null }
    },
    summary: { type: String, default: null },
    skills: {
        technical: { type: [String], default: [] },
        soft: { type: [String], default: [] },
        tools: { type: [String], default: [] },
        languages: { type: [String], default: [] }
    },
    experience: { type: [experienceSchema], default: [] },
    education: { type: [educationSchema], default: [] },
    projects: { type: [projectSchema], default: [] },
    certifications: { type: [String], default: [] },
    missingFields: { type: [String], default: [] },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    preferredLocation: { type: preferredLocationSchema, default: undefined },
    verifiedFields: { type: [String], default: [] },
    conflicts: { type: [profileConflictSchema], default: [] },
    lastAnalyzedAt: { type: Date, default: Date.now }
}, {
    timestamps: true
});

const CandidateProfileModel = mongoose.model('CandidateProfile', candidateProfileSchema);

module.exports = CandidateProfileModel;
