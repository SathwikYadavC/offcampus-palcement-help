const mongoose = require('mongoose');

const workflowRunSchema = new mongoose.Schema({
    threadId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
        required: true,
        index: true
    },
    jobId: {
        type: String,
        default: null
    },
    currentStep: {
        type: String,
        default: 'init'
    },
    status: {
        type: String,
        enum: ['running', 'awaiting_user_input', 'awaiting_approval', 'completed', 'error'],
        default: 'running'
    }
}, {
    timestamps: true
});

const WorkflowRunModel = mongoose.model('WorkflowRun', workflowRunSchema);

module.exports = WorkflowRunModel;
