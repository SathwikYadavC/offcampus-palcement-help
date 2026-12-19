const test = require('node:test');
const assert = require('node:assert/strict');

const notificationAdapter = require('../src/adapters/notification.adapter');

test('getNotificationKind returns noop for default adapter', () => {
    assert.equal(notificationAdapter.getNotificationKind(), 'noop');
});

test('emitEvent returns { emitted: false } for valid event without throwing', async () => {
    const res = await notificationAdapter.emitEvent('workflow.completed', {
        threadId: 'thread-1',
        userId: 'user-1',
        jobId: 'job-1',
        submissionId: 'sub-1',
        status: 'completed'
    });
    assert.equal(res.emitted, false);
});

test('emitEvent handles all cataloged events gracefully', async () => {
    const events = [
        'workflow.completed',
        'workflow.error',
        'application.submitted',
        'application.manual_action_required',
        'application.verification_required'
    ];
    for (const evt of events) {
        const res = await notificationAdapter.emitEvent(evt, { test: true });
        assert.equal(res.emitted, false);
    }
});

test('emitEvent never throws on invalid/empty eventName or null payload', async () => {
    const res1 = await notificationAdapter.emitEvent('', null);
    assert.equal(res1.emitted, false);

    const res2 = await notificationAdapter.emitEvent(null, undefined);
    assert.equal(res2.emitted, false);
});
