const DEFAULT_TIMEOUT_MS = 15000;

function withTimeout(timeoutMs) {
    if (typeof AbortSignal?.timeout === 'function' && timeoutMs > 0) {
        return AbortSignal.timeout(timeoutMs);
    }
    return undefined;
}

function normalizeAdzunaPayload(payload, fallbackUrl) {
    const items = Array.isArray(payload?.results) ? payload.results : [];
    return items.map((item) => {
        const locName = item?.location?.display_name
            || (Array.isArray(item?.location?.area) ? item.location.area.filter(Boolean).join(', ') : '')
            || 'India';
        const hasSalary = typeof item?.salary_min === 'number' || typeof item?.salary_max === 'number';
        return {
            externalId: item?.id !== undefined ? String(item.id) : undefined,
            title: item?.title,
            company: item?.company?.display_name || 'Unknown Company',
            description: item?.description || '',
            url: item?.redirect_url || fallbackUrl,
            applyUrl: item?.redirect_url || fallbackUrl,
            sourceUrl: item?.redirect_url || fallbackUrl,
            location: `${locName}${/\bindia\b/i.test(locName) ? '' : ', India'}`,
            employmentType: item?.contract_time || item?.contract_type,
            postedAt: item?.created,
            ...(hasSalary
                ? {
                    salary: {
                        ...(typeof item.salary_min === 'number' ? { min: item.salary_min } : {}),
                        ...(typeof item.salary_max === 'number' ? { max: item.salary_max } : {}),
                        currency: 'INR',
                        period: 'year'
                    }
                }
                : {})
        };
    });
}

function normalizeJooblePayload(payload, fallbackUrl) {
    const items = Array.isArray(payload?.jobs) ? payload.jobs : [];
    return items.map((item) => {
        const locName = item?.location || 'India';
        return {
            externalId: item?.id !== undefined ? String(item.id) : undefined,
            title: item?.title,
            company: item?.company || 'Unknown Company',
            description: item?.snippet || '',
            url: item?.link || fallbackUrl,
            applyUrl: item?.link || fallbackUrl,
            sourceUrl: item?.link || fallbackUrl,
            location: `${locName}${/\bindia\b/i.test(locName) ? '' : ', India'}`,
            employmentType: item?.type,
            postedAt: item?.updated
        };
    });
}

function normalizeJSearchPayload(payload, fallbackUrl) {
    const items = Array.isArray(payload?.data) ? payload.data : [];
    return items.map((item) => {
        const locParts = [item?.job_city, item?.job_state, item?.job_country].filter(Boolean);
        const locName = locParts.length > 0 ? locParts.join(', ') : (item?.job_is_remote ? 'Remote' : 'India');
        const hasSalary = typeof item?.job_min_salary === 'number' || typeof item?.job_max_salary === 'number';
        return {
            externalId: item?.job_id ? String(item.job_id) : undefined,
            title: item?.job_title,
            company: item?.employer_name || 'Unknown Company',
            companyLogo: item?.employer_logo || undefined,
            description: item?.job_description || '',
            url: item?.job_apply_link || item?.job_google_link || fallbackUrl,
            applyUrl: item?.job_apply_link || item?.job_google_link || fallbackUrl,
            sourceUrl: item?.job_google_link || item?.job_apply_link || fallbackUrl,
            location: item?.job_is_remote && !/\bremote\b/i.test(locName) ? `${locName}, Remote` : locName,
            employmentType: item?.job_employment_type,
            postedAt: item?.job_posted_at_datetime_utc,
            ...(hasSalary
                ? {
                    salary: {
                        ...(typeof item.job_min_salary === 'number' ? { min: item.job_min_salary } : {}),
                        ...(typeof item.job_max_salary === 'number' ? { max: item.job_max_salary } : {}),
                        ...(item.job_salary_currency ? { currency: String(item.job_salary_currency) } : {}),
                        period: 'year'
                    }
                }
                : {})
        };
    });
}

function createIndiaProviderAdapters() {
    const adzunaIndia = {
        name: 'adzuna_in',
        label: 'Adzuna India',
        region: 'IN',
        requiredEnvVars: ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY'],
        isConfigured(env = process.env) {
            return Boolean(env?.ADZUNA_APP_ID && env?.ADZUNA_APP_KEY);
        },
        normalize: normalizeAdzunaPayload,
        async search({ role, city, fetchFn = fetch, env = process.env, timeoutMs = DEFAULT_TIMEOUT_MS }) {
            if (!this.isConfigured(env)) {
                return {
                    provider: this.name,
                    status: 'unconfigured',
                    httpStatus: null,
                    rawItems: [],
                    error: `Missing credentials: ${this.requiredEnvVars.join(', ')}`
                };
            }
            const where = city || 'India';
            const params = new URLSearchParams({
                app_id: env.ADZUNA_APP_ID,
                app_key: env.ADZUNA_APP_KEY,
                what: role,
                where,
                results_per_page: '20'
            });
            const url = `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`;
            try {
                const res = await fetchFn(url, {
                    headers: { Accept: 'application/json' },
                    signal: withTimeout(timeoutMs)
                });
                if (!res.ok) {
                    return { provider: this.name, status: 'error', httpStatus: res.status, rawItems: [], error: `HTTP ${res.status}` };
                }
                const payload = await res.json();
                return {
                    provider: this.name,
                    status: 'ok',
                    httpStatus: res.status,
                    sourceUrl: 'https://www.adzuna.in/',
                    rawItems: normalizeAdzunaPayload(payload, 'https://www.adzuna.in/'),
                    error: null
                };
            } catch (err) {
                return { provider: this.name, status: 'error', httpStatus: null, rawItems: [], error: err.message };
            }
        }
    };

    const joobleIndia = {
        name: 'jooble_in',
        label: 'Jooble India',
        region: 'IN',
        requiredEnvVars: ['JOOBLE_API_KEY'],
        isConfigured(env = process.env) {
            return Boolean(env?.JOOBLE_API_KEY);
        },
        normalize: normalizeJooblePayload,
        async search({ role, city, fetchFn = fetch, env = process.env, timeoutMs = DEFAULT_TIMEOUT_MS }) {
            if (!this.isConfigured(env)) {
                return {
                    provider: this.name,
                    status: 'unconfigured',
                    httpStatus: null,
                    rawItems: [],
                    error: `Missing credentials: ${this.requiredEnvVars.join(', ')}`
                };
            }
            const url = `https://jooble.org/api/${encodeURIComponent(env.JOOBLE_API_KEY)}`;
            try {
                const res = await fetchFn(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ keywords: role, location: city ? `${city}, India` : 'India' }),
                    signal: withTimeout(timeoutMs)
                });
                if (!res.ok) {
                    return { provider: this.name, status: 'error', httpStatus: res.status, rawItems: [], error: `HTTP ${res.status}` };
                }
                const payload = await res.json();
                return {
                    provider: this.name,
                    status: 'ok',
                    httpStatus: res.status,
                    sourceUrl: 'https://in.jooble.org/',
                    rawItems: normalizeJooblePayload(payload, 'https://in.jooble.org/'),
                    error: null
                };
            } catch (err) {
                return { provider: this.name, status: 'error', httpStatus: null, rawItems: [], error: err.message };
            }
        }
    };

    const jsearchIndia = {
        name: 'jsearch_in',
        label: 'JSearch (Google for Jobs India)',
        region: 'IN',
        requiredEnvVars: ['RAPIDAPI_KEY'],
        isConfigured(env = process.env) {
            return Boolean(env?.RAPIDAPI_KEY);
        },
        normalize: normalizeJSearchPayload,
        async search({ role, city, remoteOnly, fetchFn = fetch, env = process.env, timeoutMs = DEFAULT_TIMEOUT_MS }) {
            if (!this.isConfigured(env)) {
                return {
                    provider: this.name,
                    status: 'unconfigured',
                    httpStatus: null,
                    rawItems: [],
                    error: `Missing credentials: ${this.requiredEnvVars.join(', ')}`
                };
            }
            const query = `${role} in ${city ? `${city}, India` : 'India'}`;
            const params = new URLSearchParams({
                query,
                page: '1',
                num_pages: '1',
                country: 'in',
                ...(remoteOnly ? { remote_jobs_only: 'true' } : {})
            });
            const url = `https://jsearch.p.rapidapi.com/search?${params.toString()}`;
            try {
                const res = await fetchFn(url, {
                    headers: {
                        Accept: 'application/json',
                        'X-RapidAPI-Key': env.RAPIDAPI_KEY,
                        'X-RapidAPI-Host': 'jsearch.p.rapidapi.com'
                    },
                    signal: withTimeout(timeoutMs)
                });
                if (!res.ok) {
                    return { provider: this.name, status: 'error', httpStatus: res.status, rawItems: [], error: `HTTP ${res.status}` };
                }
                const payload = await res.json();
                return {
                    provider: this.name,
                    status: 'ok',
                    httpStatus: res.status,
                    sourceUrl: 'https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch',
                    rawItems: normalizeJSearchPayload(payload, 'https://www.google.com/search?q=jobs+in+india'),
                    error: null
                };
            } catch (err) {
                return { provider: this.name, status: 'error', httpStatus: null, rawItems: [], error: err.message };
            }
        }
    };

    return [adzunaIndia, joobleIndia, jsearchIndia];
}

module.exports = {
    createIndiaProviderAdapters,
    normalizeAdzunaPayload,
    normalizeJooblePayload,
    normalizeJSearchPayload
};
