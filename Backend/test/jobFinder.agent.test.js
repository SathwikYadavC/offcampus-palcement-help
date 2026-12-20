const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { deriveProfileQuery, findJobLinksForProfile } = require('../src/agents/jobFinder.agent');
const { createJobFinderController } = require('../src/controllers/jobFinder.controller');

test('deriveProfileQuery derives role, top 5 skills, and preferred location', () => {
    const query = deriveProfileQuery({
        experience: [{ role: 'Backend Developer' }],
        skills: { technical: ['Node.js', 'Express', 'MongoDB', 'Redis', 'Docker', 'AWS'] },
        preferredLocation: { city: 'Bengaluru', country: 'India', remoteOnly: false }
    });
    assert.equal(query.role, 'Backend Developer');
    assert.deepEqual(query.skills, ['Node.js', 'Express', 'MongoDB', 'Redis', 'Docker']);
    assert.equal(query.location, 'Bengaluru, India');
});

test('findJobLinksForProfile parses and deduplicates valid Indian job URLs', async () => {
    const mockAi = {
        models: {
            async generateContent() {
                return {
                    text: JSON.stringify({
                        jobs: [
                            {
                                title: 'Node.js Developer',
                                company: 'Acme India',
                                location: 'Bengaluru',
                                url: 'https://www.naukri.com/job-listings-1',
                                source: 'naukri.com'
                            },
                            {
                                title: 'Node.js Developer Duplicate',
                                company: 'Acme India',
                                location: 'Bengaluru',
                                url: 'https://www.naukri.com/job-listings-1',
                                source: 'naukri.com'
                            }
                        ]
                    })
                };
            }
        }
    };

    const result = await findJobLinksForProfile(
        { experience: [{ role: 'Node.js Developer' }], skills: { technical: ['Node.js'] } },
        { aiClient: mockAi }
    );
    assert.equal(result.jobs.length, 1);
    assert.equal(result.jobs[0].source, 'naukri.com');
});

test('POST /api/agents/job-finder/find returns 404 when profile missing and 200 when found', async (t) => {
    let profile = null;
    const app = express();
    app.use(express.json());
    let capturedQuery = null;
    const controller = createJobFinderController({
        candidateProfileModel: {
            findOne: (q) => {
                capturedQuery = q;
                return { lean: async () => profile };
            }
        },
        findJobLinksFn: async () => ({
            jobs: [{ title: 'SDE-1', company: 'Flipkart', location: 'Bengaluru', url: 'https://careers.flipkart.com/1', source: 'flipkart' }],
            query: { role: 'SDE-1', skills: ['Node.js'], location: 'Bengaluru' }
        })
    });
    app.post('/api/agents/job-finder/find', (req, _res, next) => {
        req.user = { id: 'u1' };
        next();
    }, controller.findJobs);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => server.close());
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const missingRes = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(missingRes.status, 404);

    profile = { _id: 'p1', userId: 'u1' };
    const okRes = await fetch(`${baseUrl}/api/agents/job-finder/find`, { method: 'POST' });
    assert.equal(okRes.status, 200);
    assert.deepEqual(capturedQuery, { user: 'u1' });
    const body = await okRes.json();
    assert.equal(body.jobs.length, 1);
    assert.equal(body.jobs[0].company, 'Flipkart');
});
