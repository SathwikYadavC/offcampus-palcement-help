const dns = require('node:dns/promises');
const https = require('node:https');
const { isIP } = require('node:net');
const { parseDocument, DomUtils } = require('htmlparser2');

const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_JOB_DESCRIPTION_LENGTH = 12000;

class JobDescriptionError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = 'JobDescriptionError';
        this.statusCode = statusCode;
    }
}

function isPublicAddress(address) {
    const family = isIP(address);
    if (family === 4) {
        const [first, second, third, fourth] = address.split('.').map(Number);
        return !(
            first === 0 ||
            first === 10 ||
            first === 127 ||
            first >= 224 ||
            (first === 100 && second >= 64 && second <= 127) ||
            (first === 169 && second === 254) ||
            (first === 172 && second >= 16 && second <= 31) ||
            (first === 192 && (second === 0 || second === 168 || (second === 88 && third === 99))) ||
            (first === 198 && (second === 18 || second === 19 || (second === 51 && third === 100))) ||
            (first === 203 && second === 0 && third === 113) ||
            (first === 168 && second === 63 && third === 129 && fourth === 16)
        );
    }

    if (family === 6) {
        const normalizedAddress = address.toLowerCase();
        return (
            /^[23]/.test(normalizedAddress) &&
            !normalizedAddress.startsWith('2001:db8:') &&
            !normalizedAddress.startsWith('2001:0:') &&
            !normalizedAddress.startsWith('2001::') &&
            !normalizedAddress.startsWith('2001:2:') &&
            !normalizedAddress.startsWith('2001:10:') &&
            !normalizedAddress.startsWith('2001:20:') &&
            !normalizedAddress.startsWith('2002:') &&
            !normalizedAddress.startsWith('3fff:')
        );
    }

    return false;
}

function parseJobUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || rawUrl.length > 2048) {
        throw new JobDescriptionError('Enter a valid HTTPS link to a job posting.');
    }

    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        throw new JobDescriptionError('Enter a valid HTTPS link to a job posting.');
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
    if (
        url.protocol !== 'https:' ||
        !hostname ||
        url.username ||
        url.password ||
        (url.port && url.port !== '443') ||
        isIP(hostname) ||
        hostname === 'localhost' ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local')
    ) {
        throw new JobDescriptionError('Use a public HTTPS link to a job posting.');
    }

    url.hostname = hostname;
    url.hash = '';
    return url;
}

async function lookupPublicAddress(url) {
    let addresses;
    try {
        addresses = await dns.lookup(url.hostname, { all: true, verbatim: true });
    } catch {
        throw new JobDescriptionError('Could not resolve that job posting link.', 422);
    }

    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
        throw new JobDescriptionError('That link must point to a public job posting.', 400);
    }

    return addresses[0];
}

function fetchJobPage(url, redirectCount = 0) {
    return lookupPublicAddress(url).then((address) => new Promise((resolve, reject) => {
        let settled = false;
        const fail = (error) => {
            if (!settled) {
                settled = true;
                reject(error);
            }
        };
        const succeed = (value) => {
            if (!settled) {
                settled = true;
                resolve(value);
            }
        };

        const request = https.request({
            hostname: address.address,
            family: address.family,
            port: 443,
            path: `${url.pathname}${url.search}`,
            method: 'GET',
            servername: url.hostname,
            headers: {
                Host: url.host,
                Accept: 'text/html,application/xhtml+xml',
                'User-Agent': 'InterviewPreparationApp/1.0'
            }
        }, (response) => {
            response.on('error', () => {
                fail(new JobDescriptionError('Could not read that job page. Paste the description instead.', 422));
            });
            const statusCode = response.statusCode || 0;
            if (statusCode >= 300 && statusCode < 400) {
                const location = response.headers.location;
                response.resume();
                if (!location || redirectCount >= MAX_REDIRECTS) {
                    fail(new JobDescriptionError('That job posting redirected too many times.', 422));
                    return;
                }

                response.once('end', () => {
                    let redirectUrl;
                    try {
                        redirectUrl = parseJobUrl(new URL(location, url).toString());
                    } catch {
                        fail(new JobDescriptionError('That job page redirected to an unsupported address.', 422));
                        return;
                    }
                    fetchJobPage(redirectUrl, redirectCount + 1).then(succeed, fail);
                });
                return;
            }

            if (statusCode < 200 || statusCode >= 300) {
                response.resume();
                fail(new JobDescriptionError('Could not read that job page. Paste the description instead.', 422));
                return;
            }

            const contentType = String(response.headers['content-type'] || '').toLowerCase();
            if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
                response.resume();
                fail(new JobDescriptionError('That link does not contain a readable job page.', 422));
                return;
            }

            if (Number(response.headers['content-length']) > MAX_RESPONSE_BYTES) {
                response.resume();
                fail(new JobDescriptionError('That job page is too large to read. Paste the description instead.', 422));
                return;
            }

            const chunks = [];
            let responseBytes = 0;
            response.on('data', (chunk) => {
                responseBytes += chunk.length;
                if (responseBytes > MAX_RESPONSE_BYTES) {
                    response.destroy();
                    fail(new JobDescriptionError('That job page is too large to read. Paste the description instead.', 422));
                    return;
                }
                chunks.push(chunk);
            });
            response.on('end', () => succeed(Buffer.concat(chunks).toString('utf8')));
        });

        request.setTimeout(8000, () => {
            request.destroy(new JobDescriptionError('Timed out while reading that job page.', 422));
        });
        request.on('error', (error) => {
            fail(error instanceof JobDescriptionError
                ? error
                : new JobDescriptionError('Could not read that job page. Paste the description instead.', 422));
        });
        request.end();
    }));
}

function getJobPostingObjects(value, results = []) {
    const pending = [value];
    while (pending.length) {
        const current = pending.pop();
        if (Array.isArray(current)) {
            for (const item of current) {
                pending.push(item);
            }
        } else if (current && typeof current === 'object') {
            const types = Array.isArray(current['@type']) ? current['@type'] : [current['@type']];
            if (types.some((type) => typeof type === 'string' && type.split('/').pop() === 'JobPosting')) {
                results.push(current);
            }
            for (const item of Object.values(current)) {
                pending.push(item);
            }
        }
    }
    return results;
}

function getElementsByTagNames(root, tagNames) {
    const elements = [];
    const pending = [];
    for (let index = (root.children || []).length - 1; index >= 0; index -= 1) {
        pending.push(root.children[index]);
    }
    while (pending.length) {
        const element = pending.pop();
        if (tagNames.has(element.name)) {
            elements.push(element);
        }
        if (element.children) {
            for (let index = element.children.length - 1; index >= 0; index -= 1) {
                pending.push(element.children[index]);
            }
        }
    }
    return elements;
}

function getVisibleText(node) {
    const text = [];
    const pending = [node];
    while (pending.length) {
        const current = pending.pop();
        if (current.type === 'text') {
            text.push(current.data);
        } else if (current.children) {
            for (let index = current.children.length - 1; index >= 0; index -= 1) {
                pending.push(current.children[index]);
            }
        }
    }
    return text.join(' ');
}

function htmlToText(value) {
    return getVisibleText(parseDocument(value)).replace(/\s+/g, ' ').trim();
}

function extractJobDescriptionFromHtml(html) {
    const document = parseDocument(html);
    const structuredFields = [];

    const elements = getElementsByTagNames(document, new Set([
        'script', 'style', 'noscript', 'nav', 'header', 'footer', 'svg', 'main', 'article'
    ]));
    const structuredDataScripts = elements.filter((element) =>
        element.name === 'script' &&
        DomUtils.getAttributeValue(element, 'type') === 'application/ld+json'
    );

    for (const script of structuredDataScripts) {
        try {
            const json = JSON.parse(DomUtils.getText(script));
            for (const posting of getJobPostingObjects(json)) {
                for (const field of [
                    'title',
                    'description',
                    'qualifications',
                    'responsibilities',
                    'skills',
                    'employmentType'
                ]) {
                    const value = posting[field];
                    if (typeof value === 'string') {
                        structuredFields.push(htmlToText(value));
                    } else if (Array.isArray(value)) {
                        structuredFields.push(value.map(htmlToText).join(' '));
                    }
                }
            }
        } catch {
            // Ignore malformed structured data and try visible page text below.
        }
    }

    let description = structuredFields.filter(Boolean).join('\n');
    if (description.length < 100) {
        const excludedElements = new Set(['script', 'style', 'noscript', 'nav', 'header', 'footer', 'svg']);
        for (const element of elements) {
            if (excludedElements.has(element.name)) {
                DomUtils.removeElement(element);
            }
        }
        const content = elements.find((element) => element.name === 'main') ||
            elements.find((element) => element.name === 'article') ||
            document;
        const pageText = getVisibleText(content).replace(/\s+/g, ' ').trim();
        if (pageText.length > description.length) {
            description = pageText;
        }
    }

    description = description.replace(/\s+/g, ' ').trim().slice(0, MAX_JOB_DESCRIPTION_LENGTH);
    if (description.length < 100) {
        throw new JobDescriptionError(
            'Could not find a readable job description on that page. Paste the description instead.',
            422
        );
    }

    return description;
}

/**
 * @description Fetch and extract readable job details from a public HTTPS posting.
 */
async function extractJobDescriptionFromUrl(rawUrl) {
    const url = parseJobUrl(rawUrl);
    const html = await fetchJobPage(url);
    return extractJobDescriptionFromHtml(html);
}

module.exports = {
    JobDescriptionError,
    extractJobDescriptionFromHtml,
    extractJobDescriptionFromUrl,
    isPublicAddress,
    parseJobUrl
};
