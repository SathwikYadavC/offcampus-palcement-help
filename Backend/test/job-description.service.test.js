const assert = require('node:assert/strict');
const dns = require('node:dns/promises');
const https = require('node:https');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const {
    extractJobDescriptionFromHtml,
    extractJobDescriptionFromUrl,
    isPublicAddress,
    parseJobUrl
} = require('../src/services/job-description.service');

test('extracts job details from JobPosting structured data', () => {
    const html = `
        <script type="application/ld+json">
            {
                "@context": "https://schema.org",
                "@type": "JobPosting",
                "title": "Software Engineer",
                "description": "<p>Build services using Node.js and React.</p>",
                "qualifications": "Several years of experience building reliable software systems and collaborating with product teams.",
                "skills": ["JavaScript", "MongoDB"]
            }
        </script>
        <main>Other page content</main>
    `;

    const description = extractJobDescriptionFromHtml(html);
    assert.match(description, /Software Engineer/);
    assert.match(description, /Node\.js and React/);
    assert.match(description, /JavaScript MongoDB/);
});

test('falls back to readable page content and removes non-content elements', () => {
    const html = `
        <nav>Navigation text that should not appear</nav>
        <script>Ignore this content</script>
        <main>
            <h1>Frontend Developer</h1>
            <p>Join our team to build accessible web products with React, JavaScript,
            CSS, collaboration, testing, and performance optimization.</p>
        </main>
    `;

    const description = extractJobDescriptionFromHtml(html);
    assert.match(description, /Frontend Developer/);
    assert.doesNotMatch(description, /Navigation text|Ignore this content/);
});

test('accepts public HTTPS job links and rejects unsafe URL forms', () => {
    assert.equal(parseJobUrl('https://jobs.example.com/role').hostname, 'jobs.example.com');
    assert.equal(parseJobUrl('https://jobs.example.com./role').hostname, 'jobs.example.com');
    assert.throws(() => parseJobUrl('http://jobs.example.com/role'), /public HTTPS/);
    assert.throws(() => parseJobUrl('https://127.0.0.1/'), /public HTTPS/);
    assert.throws(() => parseJobUrl('https://localhost/'), /public HTTPS/);
    assert.throws(() => parseJobUrl('https://jobs.example.com:8443/role'), /public HTTPS/);
});

test('accepts public IPs and rejects non-public IP ranges', () => {
    assert.equal(isPublicAddress('8.8.8.8'), true);
    assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
    assert.equal(isPublicAddress('10.0.0.1'), false);
    assert.equal(isPublicAddress('127.0.0.1'), false);
    assert.equal(isPublicAddress('168.63.129.16'), false);
    assert.equal(isPublicAddress('::1'), false);
    assert.equal(isPublicAddress('fc00::1'), false);
});

test('fetches job pages using the validated public IP address', async (t) => {
    const originalLookup = dns.lookup;
    const originalRequest = https.request;
    let requestOptions;

    t.after(() => {
        dns.lookup = originalLookup;
        https.request = originalRequest;
    });

    dns.lookup = async () => [{ address: '8.8.8.8', family: 4 }];
    https.request = (options, onResponse) => {
        requestOptions = options;
        const request = new EventEmitter();
        request.setTimeout = () => request;
        request.end = () => {
            const response = new EventEmitter();
            response.statusCode = 200;
            response.headers = { 'content-type': 'text/html' };
            process.nextTick(() => {
                onResponse(response);
                response.emit('data', Buffer.from(`
                    <main>
                        <h1>Platform Engineer</h1>
                        <p>Build and operate reliable cloud services with Linux, containers,
                        distributed systems, monitoring, automation, and collaboration.</p>
                    </main>
                `));
                response.emit('end');
            });
        };
        return request;
    };

    const description = await extractJobDescriptionFromUrl('https://jobs.example.com/platform');
    assert.match(description, /Platform Engineer/);
    assert.equal(requestOptions.hostname, '8.8.8.8');
    assert.equal(requestOptions.servername, 'jobs.example.com');
});

test('does not make HTTPS requests when DNS resolves to a private address', async (t) => {
    const originalLookup = dns.lookup;
    const originalRequest = https.request;
    t.after(() => {
        dns.lookup = originalLookup;
        https.request = originalRequest;
    });

    dns.lookup = async () => [{ address: '169.254.1.1', family: 4 }];
    https.request = () => {
        throw new Error('Request should not be made for a private address');
    };

    await assert.rejects(
        extractJobDescriptionFromUrl('https://jobs.example.com/role'),
        /public job posting/
    );
});

test('validates redirect destinations before making another request', async (t) => {
    const originalLookup = dns.lookup;
    const originalRequest = https.request;
    let requestCount = 0;
    t.after(() => {
        dns.lookup = originalLookup;
        https.request = originalRequest;
    });

    dns.lookup = async (hostname) => [{
        address: hostname === 'jobs.example.com' ? '8.8.8.8' : '127.0.0.1',
        family: 4
    }];
    https.request = (_options, onResponse) => {
        requestCount += 1;
        const request = new EventEmitter();
        request.setTimeout = () => request;
        request.end = () => {
            const response = new EventEmitter();
            response.statusCode = 302;
            response.headers = { location: 'https://internal.example/private' };
            response.resume = () => process.nextTick(() => response.emit('end'));
            process.nextTick(() => onResponse(response));
        };
        return request;
    };

    await assert.rejects(
        extractJobDescriptionFromUrl('https://jobs.example.com/role'),
        /public job posting/
    );
    assert.equal(requestCount, 1);
});
