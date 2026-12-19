const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

/**
 * Calls a Gemini operation with an optional model fallback chain and bounded
 * exponential-backoff retries.
 *
 * When `fallbackModels` is provided, each chain attempt tries `model` first,
 * then each model in `fallbackModels` on retryable errors ([408, 429, 500, 502,
 * 503, 504]) before sleeping and retrying the chain. Non-retryable errors
 * (e.g. 400, 401, 403, 404) throw immediately without fallback or retry.
 *
 * Default `attempts` is `2` when `fallbackModels` is non-empty (up to 2 x 3 = 6
 * total calls) and `3` for primary-only calls.
 */
async function callGeminiWithRetry(
    fn,
    { model, fallbackModels, attempts, baseDelayMs = 800, maxDelayMs = 8000 } = {}
) {
    const hasFallbacks = Array.isArray(fallbackModels) && fallbackModels.length > 0;
    const maxAttempts = attempts ?? (hasFallbacks ? 2 : 3);
    const modelsToTry = hasFallbacks ? [model, ...fallbackModels] : [model];

    let lastErr;
    for (let i = 0; i < maxAttempts; i += 1) {
        for (const currentModel of modelsToTry) {
            try {
                return await fn({ model: currentModel });
            } catch (err) {
                lastErr = err;
                const status = Number(err?.status ?? err?.code ?? err?.response?.status);
                const retryable = RETRYABLE_STATUSES.has(status);
                if (!retryable) {
                    throw err;
                }
            }
        }
        if (i === maxAttempts - 1) {
            throw lastErr;
        }
        const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** i) + Math.floor(Math.random() * 400);
        await new Promise((resolve) => setTimeout(resolve, delay));
    }
    throw lastErr;
}

module.exports = {
    callGeminiWithRetry,
    RETRYABLE_STATUSES
};
