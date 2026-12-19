const assert = require('node:assert/strict');
const test = require('node:test');
const { callGeminiWithRetry } = require('../src/services/geminiRetry.service');
const { GEMINI_MODEL, GEMINI_FALLBACK_MODELS } = require('../src/services/ai.service');

test('callGeminiWithRetry succeeds on first attempt without retrying', async () => {
    let calls = 0;
    const res = await callGeminiWithRetry(async () => {
        calls += 1;
        return 'ok';
    });
    assert.equal(res, 'ok');
    assert.equal(calls, 1);
});

test('callGeminiWithRetry retries on 503 then succeeds', async () => {
    let calls = 0;
    const res = await callGeminiWithRetry(async () => {
        calls += 1;
        if (calls === 1) {
            const err = new Error('No capacity');
            err.status = 503;
            throw err;
        }
        return 'recovered';
    }, { attempts: 3, baseDelayMs: 5, maxDelayMs: 20 });

    assert.equal(res, 'recovered');
    assert.equal(calls, 2);
});

test('callGeminiWithRetry retries on 429 then succeeds', async () => {
    let calls = 0;
    const res = await callGeminiWithRetry(async () => {
        calls += 1;
        if (calls === 1) {
            const err = new Error('Rate limited');
            err.status = 429;
            throw err;
        }
        return 'ok';
    }, { attempts: 3, baseDelayMs: 5, maxDelayMs: 20 });

    assert.equal(res, 'ok');
    assert.equal(calls, 2);
});

test('callGeminiWithRetry does not retry on 400, 401, 403, or 404', async () => {
    for (const status of [400, 401, 403, 404]) {
        let calls = 0;
        await assert.rejects(
            () => callGeminiWithRetry(async () => {
                calls += 1;
                const err = new Error(`HTTP ${status}`);
                err.status = status;
                throw err;
            }, { attempts: 3, baseDelayMs: 5, maxDelayMs: 20 }),
            (err) => err.status === status
        );
        assert.equal(calls, 1, `Expected 1 call for non-retryable status ${status}`);
    }
});

test('callGeminiWithRetry retries up to attempts times then throws last error', async () => {
    let calls = 0;
    await assert.rejects(
        () => callGeminiWithRetry(async () => {
            calls += 1;
            const err = new Error('Bad Gateway');
            err.status = 502;
            throw err;
        }, { attempts: 3, baseDelayMs: 5, maxDelayMs: 20 }),
        (err) => err.status === 502
    );
    assert.equal(calls, 3);
});

test('callGeminiWithRetry applies backoff delay within [baseDelayMs, maxDelayMs + 400]', async () => {
    const delays = [];
    const origSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...args) => {
        delays.push(ms);
        return origSetTimeout(fn, 0, ...args);
    };

    try {
        let calls = 0;
        await callGeminiWithRetry(async () => {
            calls += 1;
            if (calls < 3) {
                const err = new Error('Service Unavailable');
                err.status = 503;
                throw err;
            }
            return 'done';
        }, { attempts: 3, baseDelayMs: 800, maxDelayMs: 8000 });

        assert.equal(delays.length, 2);
        for (const d of delays) {
            assert.ok(d >= 800 && d <= 8400, `Unexpected backoff delay ${d}`);
        }
    } finally {
        globalThis.setTimeout = origSetTimeout;
    }
});

test('ai.service exports unchanged GEMINI_MODEL and expected GEMINI_FALLBACK_MODELS', () => {
    assert.equal(GEMINI_MODEL, 'gemini-4-hydrogen');
    assert.deepEqual(GEMINI_FALLBACK_MODELS, ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']);
});

for (const status of [503, 502, 429]) {
    test(`callGeminiWithRetry falls back immediately on primary ${status} without chain retry`, async () => {
        const modelsCalled = [];
        const res = await callGeminiWithRetry(async ({ model }) => {
            modelsCalled.push(model);
            if (model === 'gemini-4-hydrogen') {
                const err = new Error(`Primary ${status}`);
                err.status = status;
                throw err;
            }
            return `ok-from-${model}`;
        }, {
            model: GEMINI_MODEL,
            fallbackModels: GEMINI_FALLBACK_MODELS,
            attempts: 3,
            baseDelayMs: 1,
            maxDelayMs: 5
        });

        assert.equal(res, 'ok-from-gemini-3.5-flash-lite');
        assert.deepEqual(modelsCalled, ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
    });
}

for (const status of [400, 401]) {
    test(`callGeminiWithRetry does not trigger fallback on non-retryable ${status}`, async () => {
        const modelsCalled = [];
        await assert.rejects(
            () => callGeminiWithRetry(async ({ model }) => {
                modelsCalled.push(model);
                const err = new Error(`Client error ${status}`);
                err.status = status;
                throw err;
            }, {
                model: GEMINI_MODEL,
                fallbackModels: GEMINI_FALLBACK_MODELS,
                attempts: 3,
                baseDelayMs: 1,
                maxDelayMs: 5
            }),
            (err) => err.status === status
        );
        assert.deepEqual(modelsCalled, ['gemini-4-hydrogen']);
    });
}

test('callGeminiWithRetry retries whole chain after all models fail once and succeeds on second pass primary', async () => {
    const modelsCalled = [];
    const res = await callGeminiWithRetry(async ({ model }) => {
        modelsCalled.push(model);
        if (modelsCalled.length <= 3) {
            const err = new Error('All down pass 1');
            err.status = 503;
            throw err;
        }
        return 'recovered-on-pass-2';
    }, {
        model: GEMINI_MODEL,
        fallbackModels: GEMINI_FALLBACK_MODELS,
        attempts: 3,
        baseDelayMs: 1,
        maxDelayMs: 5
    });

    assert.equal(res, 'recovered-on-pass-2');
    assert.deepEqual(modelsCalled, [
        'gemini-4-hydrogen',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash-lite',
        'gemini-4-hydrogen'
    ]);
});

test('callGeminiWithRetry throws last error after bounded chain attempts when all models fail', async () => {
    const modelsCalled = [];
    await assert.rejects(
        () => callGeminiWithRetry(async ({ model }) => {
            modelsCalled.push(model);
            const err = new Error(`Outage on ${model}`);
            err.status = 503;
            throw err;
        }, {
            model: GEMINI_MODEL,
            fallbackModels: GEMINI_FALLBACK_MODELS,
            attempts: 3,
            baseDelayMs: 1,
            maxDelayMs: 5
        }),
        (err) => err.status === 503 && err.message === 'Outage on gemini-2.5-flash-lite'
    );

    assert.equal(modelsCalled.length, 9);
    assert.deepEqual(modelsCalled, [
        'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite',
        'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite',
        'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'
    ]);
});

test('callGeminiWithRetry defaults to 2 chain attempts (6 calls) when fallbackModels is provided', async () => {
    const modelsCalled = [];
    await assert.rejects(
        () => callGeminiWithRetry(async ({ model }) => {
            modelsCalled.push(model);
            const err = new Error('503');
            err.status = 503;
            throw err;
        }, {
            model: GEMINI_MODEL,
            fallbackModels: GEMINI_FALLBACK_MODELS,
            baseDelayMs: 1,
            maxDelayMs: 5
        }),
        (err) => err.status === 503
    );

    assert.equal(modelsCalled.length, 6);
});
