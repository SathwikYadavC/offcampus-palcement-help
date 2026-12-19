const { BaseCheckpointSaver, MemorySaver } = require('@langchain/langgraph');
const WorkflowCheckpointModel = require('../../models/workflowCheckpoint.model');

function encodeTypedBytes(bytes) {
    return Buffer.from(bytes).toString('base64');
}

function decodeTypedBytes(base64Str) {
    return Uint8Array.from(Buffer.from(base64Str, 'base64'));
}

/**
 * MongoDB-backed LangGraph BaseCheckpointSaver implementation.
 * Uses LangGraph's built-in serde (dumpsTyped / loadsTyped) encoded as base64
 * so non-JSON values (Dates, Buffers, undefined) round-trip safely.
 */
class MongoCheckpointSaver extends BaseCheckpointSaver {
    constructor({ checkpointModel = WorkflowCheckpointModel } = {}) {
        super();
        this.checkpointModel = checkpointModel;
    }

    async getTuple(config) {
        const threadId = config?.configurable?.thread_id;
        const checkpointNs = config?.configurable?.checkpoint_ns ?? '';
        const checkpointId = config?.configurable?.checkpoint_id;
        if (!threadId) return undefined;

        const query = checkpointId
            ? { threadId, checkpointNs, checkpointId }
            : { threadId, checkpointNs };

        const doc = await this.checkpointModel.findOne(query).sort({ createdAt: -1 });
        if (!doc) return undefined;

        const checkpoint = await this.serde.loadsTyped(
            doc.checkpointType,
            decodeTypedBytes(doc.checkpointData)
        );
        const metadata = await this.serde.loadsTyped(
            doc.metadataType,
            decodeTypedBytes(doc.metadataData)
        );

        const pendingWrites = [];
        for (const w of doc.writes || []) {
            const val = await this.serde.loadsTyped(w.type, decodeTypedBytes(w.value));
            pendingWrites.push([w.taskId, w.channel, val]);
        }

        return {
            config: {
                configurable: {
                    thread_id: threadId,
                    checkpoint_ns: checkpointNs,
                    checkpoint_id: doc.checkpointId
                }
            },
            checkpoint,
            metadata,
            parentConfig: doc.parentCheckpointId
                ? {
                    configurable: {
                        thread_id: threadId,
                        checkpoint_ns: checkpointNs,
                        checkpoint_id: doc.parentCheckpointId
                    }
                }
                : undefined,
            pendingWrites
        };
    }

    async *list(config, options = {}) {
        const threadId = config?.configurable?.thread_id;
        const checkpointNs = config?.configurable?.checkpoint_ns;
        const query = {};
        if (threadId) query.threadId = threadId;
        if (checkpointNs !== undefined) query.checkpointNs = checkpointNs;

        const limit = options.limit ? Number(options.limit) : 20;
        const docs = await this.checkpointModel.find(query).sort({ createdAt: -1 }).limit(limit);

        for (const doc of docs) {
            const checkpoint = await this.serde.loadsTyped(
                doc.checkpointType,
                decodeTypedBytes(doc.checkpointData)
            );
            const metadata = await this.serde.loadsTyped(
                doc.metadataType,
                decodeTypedBytes(doc.metadataData)
            );
            yield {
                config: {
                    configurable: {
                        thread_id: doc.threadId,
                        checkpoint_ns: doc.checkpointNs,
                        checkpoint_id: doc.checkpointId
                    }
                },
                checkpoint,
                metadata,
                parentConfig: doc.parentCheckpointId
                    ? {
                        configurable: {
                            thread_id: doc.threadId,
                            checkpoint_ns: doc.checkpointNs,
                            checkpoint_id: doc.parentCheckpointId
                        }
                    }
                    : undefined
            };
        }
    }

    async put(config, checkpoint, metadata) {
        const threadId = config?.configurable?.thread_id;
        const checkpointNs = config?.configurable?.checkpoint_ns ?? '';
        const parentCheckpointId = config?.configurable?.checkpoint_id ?? null;

        const [checkpointType, checkpointBytes] = await this.serde.dumpsTyped(checkpoint);
        const [metadataType, metadataBytes] = await this.serde.dumpsTyped(metadata);

        await this.checkpointModel.findOneAndUpdate(
            { threadId, checkpointId: checkpoint.id },
            {
                threadId,
                checkpointNs,
                checkpointId: checkpoint.id,
                parentCheckpointId,
                checkpointType,
                checkpointData: encodeTypedBytes(checkpointBytes),
                metadataType,
                metadataData: encodeTypedBytes(metadataBytes)
            },
            { upsert: true, new: true }
        );

        return {
            configurable: {
                thread_id: threadId,
                checkpoint_ns: checkpointNs,
                checkpoint_id: checkpoint.id
            }
        };
    }

    async putWrites(config, writes, taskId) {
        const threadId = config?.configurable?.thread_id;
        const checkpointNs = config?.configurable?.checkpoint_ns ?? '';
        const checkpointId = config?.configurable?.checkpoint_id;
        if (!threadId || !checkpointId) return;

        const encodedWrites = [];
        for (let idx = 0; idx < writes.length; idx += 1) {
            const [channel, value] = writes[idx];
            const [type, bytes] = await this.serde.dumpsTyped(value);
            encodedWrites.push({
                taskId,
                channel,
                type,
                value: encodeTypedBytes(bytes),
                idx
            });
        }

        await this.checkpointModel.updateOne(
            { threadId, checkpointNs, checkpointId },
            { $push: { writes: { $each: encodedWrites } } }
        );
    }

    async deleteThread(threadId) {
        await this.checkpointModel.deleteMany({ threadId });
    }
}

function createInMemoryCheckpointer() {
    return new MemorySaver();
}

module.exports = {
    MongoCheckpointSaver,
    createInMemoryCheckpointer
};
