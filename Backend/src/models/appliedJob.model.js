const mongoose = require('mongoose');

const appliedJobSchema = new mongoose.Schema({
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
    appliedAt: {
        type: Date,
        default: Date.now
    },
    deadlineAt: {
        type: Date
    },
    source: {
        type: String,
        trim: true
    },
    applyUrl: {
        type: String,
        trim: true
    },
    notes: {
        type: String,
        trim: true
    }
}, {
    timestamps: true
});

appliedJobSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const AppliedJobModel = mongoose.model('AppliedJob', appliedJobSchema);

module.exports = AppliedJobModel;
