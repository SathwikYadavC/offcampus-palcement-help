const mongoose = require('mongoose');

const userJobLinkSchema = new mongoose.Schema({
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
    source: {
        type: String,
        enum: ['ai_finder', 'manual_apply', 'discovery', 'backfill', 'whatsapp_official'],
        default: 'discovery'
    },
    discoveredAt: {
        type: Date,
        default: Date.now
    },
    matchProcessed: {
        type: Boolean,
        default: false
    },
    matchProcessedAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

userJobLinkSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const UserJobLinkModel = mongoose.model('UserJobLink', userJobLinkSchema);

module.exports = UserJobLinkModel;
