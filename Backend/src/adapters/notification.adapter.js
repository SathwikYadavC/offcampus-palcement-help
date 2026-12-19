/**
 * Notification adapter (default no-op implementation).
 * SNS swap contract: publish `JSON.stringify(payload)` to `process.env.SNS_TOPIC_ARN`
 * with `MessageAttributes: { eventName: { DataType: 'String', StringValue: eventName } }`
 * and return `{ emitted: true, messageId }`. On failure, log and return
 * `{ emitted: false, error: err.message }` without throwing.
 */
async function emitEvent(eventName, payload) {
    if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
        console.log(`[notification:noop] ${eventName}`, payload?.userId || '');
    }
    return { emitted: false };
}

function getNotificationKind() {
    return 'noop';
}

module.exports = {
    emitEvent,
    getNotificationKind
};
