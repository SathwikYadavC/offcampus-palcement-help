const mongoose = require('mongoose');

const jobListingSchema = new mongoose.Schema({
    source: {
        type: {
            type: String,
            enum: ['rss', 'api', 'url', 'manual'],
            required: true
        },
        name: { type: String, required: true, trim: true },
        url: { type: String, required: true, trim: true }
    },
    externalId: { type: String, trim: true },
    fingerprint: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    company: {
        name: { type: String, required: true, trim: true, index: true },
        website: { type: String, trim: true },
        logoUrl: { type: String, trim: true }
    },
    role: {
        title: { type: String, required: true, trim: true },
        department: { type: String, trim: true }
    },
    location: {
        city: { type: String, trim: true },
        region: { type: String, trim: true },
        country: { type: String, trim: true },
        remote: { type: Boolean, default: false, index: true }
    },
    employmentType: {
        type: String,
        enum: ['full_time', 'part_time', 'internship', 'contract', 'temporary', 'other']
    },
    experienceLevel: {
        type: String,
        enum: ['intern', 'entry', 'mid', 'senior', 'lead', 'unspecified'],
        index: true
    },
    description: {
        raw: { type: String, required: true },
        summary: { type: String }
    },
    skills: {
        required: { type: [String], default: [] },
        preferred: { type: [String], default: [] },
        extractionSource: {
            type: String,
            enum: ['deterministic', 'gemini', 'mixed'],
            default: 'deterministic'
        }
    },
    postedAt: { type: String },
    deadlineAt: { type: String },
    applyUrl: { type: String, required: true, trim: true },
    sourceUrl: { type: String, required: true, trim: true },
    salary: {
        min: { type: Number },
        max: { type: Number },
        currency: { type: String },
        period: { type: String, enum: ['year', 'month', 'hour'] }
    },
    metadata: {
        discoveredAt: { type: String, required: true },
        parserVersion: { type: String, required: true }
    },
    extractionConfidence: {
        type: Number,
        min: 0,
        max: 1,
        required: true
    }
}, {
    timestamps: true
});

const JobListingModel = mongoose.model('JobListing', jobListingSchema);

module.exports = JobListingModel;
