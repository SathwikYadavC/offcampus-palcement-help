const mongoose = require('mongoose');

const pendingWriteSchema = new mongoose.Schema({
    taskId: { type: String, required: true },
    channel: { type: String, required: true },
    type: { type: String, required: true },
    value: { type: String, required: true },
    idx: { type: Number, required: true }
}, { _id: false });

const workflowCheckpointSchema = new mongoose.Schema({
    threadId: {
        type: String,
        required: true,
        index: true
    },
    checkpointNs: {
        type: String,
        default: ''
    },
    checkpointId: {
        type: String,
        required: true
    },
    parentCheckpointId: {
        type: String,
        default: null
    },
    checkpointType: {
        type: String,
        required: true
    },
    checkpointData: {
        type: String,
        required: true
    },
    metadataType: {
        type: String,
        required: true
    },
    metadataData: {
        type: String,
        required: true
    },
    writes: {
        type: [pendingWriteSchema],
        default: []
    }
}, {
    timestamps: true
});

workflowCheckpointSchema.index({ threadId: 1, checkpointId: 1 }, { unique: true });

const WorkflowCheckpointModel = mongoose.model('WorkflowCheckpoint', workflowCheckpointSchema);

module.exports = WorkflowCheckpointModel;
