import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import JobsPage from '../src/features/jobs/pages/JobsPage.jsx';
import * as jobsApi from '../src/features/jobs/services/jobs.api.js';
import * as matchingApi from '../src/features/matching/services/matching.api.js';

vi.mock('../src/features/jobs/services/jobs.api.js', () => ({
    listJobs: vi.fn(),
    discoverJobs: vi.fn(),
    listSubmissions: vi.fn()
}));

vi.mock('../src/features/matching/services/matching.api.js', () => ({
    runMatching: vi.fn(),
    listMatches: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('JobsPage', () => {
    it('renders manual-apply warning, Yes apply manually prompt, and external apply link for workday job', async () => {
        jobsApi.listJobs.mockResolvedValue({
            jobs: [{
                _id: 'job_1',
                ats: 'workday',
                company: { name: 'Acme Corp' },
                role: { title: 'Backend Engineer' },
                location: { city: 'Bengaluru', country: 'India', remote: false },
                skills: { extractionSource: 'deterministic' },
                applyUrl: 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/1'
            }],
            pagination: { page: 1, limit: 10, total: 1, totalPages: 1 }
        });
        jobsApi.listSubmissions.mockResolvedValue({ submissions: [] });
        matchingApi.listMatches.mockResolvedValue({
            matches: [{
                _id: 'm1',
                jobId: 'job_1',
                score: 55,
                missingSkills: { required: [], preferred: [] },
                jobSkillsSource: 'deterministic'
            }]
        });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Backend Engineer')).toBeTruthy();
        });

        expect(screen.getByRole('note').textContent).toMatch(/workday/i);
        expect(screen.getByText('Explicitly required')).toBeTruthy();
        expect(screen.getByText('Want to apply?')).toBeTruthy();
        const manualLink = screen.getByRole('link', { name: 'Yes, apply manually' });
        expect(manualLink.getAttribute('href')).toBe('/applications/job_1');
        const extLink = screen.getByRole('link', { name: 'Open on Acme Corp site' });
        expect(extLink.getAttribute('href')).toBe('https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/1');
    });

    it('triggers Discover Jobs -> runMatching -> re-fetch and displays summary', async () => {
        jobsApi.listJobs.mockResolvedValue({ jobs: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } });
        jobsApi.listSubmissions.mockResolvedValue({ submissions: [] });
        matchingApi.listMatches.mockResolvedValue({ matches: [] });
        jobsApi.discoverJobs.mockResolvedValue({
            listings: [{ _id: 'j1', source: { name: 'Remotive', url: 'https://remotive.com/api/remote-jobs' } }, { _id: 'j2', source: { name: 'Remotive', url: 'https://remotive.com/api/remote-jobs' } }],
            errors: [],
            persisted: 2
        });
        matchingApi.runMatching.mockResolvedValue({ matches: [{ _id: 'm1' }], summary: { matched: 1 } });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'No jobs discovered yet' })).toBeTruthy();
        });

        fireEvent.click(screen.getAllByRole('button', { name: 'Discover Jobs' })[0]);

        await waitFor(() => {
            expect(jobsApi.discoverJobs).toHaveBeenCalledTimes(1);
            expect(matchingApi.runMatching).toHaveBeenCalledTimes(1);
            expect(jobsApi.listJobs).toHaveBeenCalledTimes(2);
            expect(matchingApi.listMatches).toHaveBeenCalledTimes(2);
        });

        expect(screen.getByRole('status').textContent).toContain('Discovered 2 jobs (0 failed sources). Matched 1 jobs.');
    });

    it('renders match tier badges, missing skills, Want to apply prompts, and sorts by score descending', async () => {
        jobsApi.listJobs.mockResolvedValue({
            jobs: [
                {
                    _id: 'job_weak',
                    ats: 'greenhouse',
                    company: { name: 'WeakCo' },
                    role: { title: 'Role Weak' },
                    skills: { extractionSource: 'deterministic' },
                    applyUrl: 'https://boards.greenhouse.io/weak/1'
                },
                {
                    _id: 'job_unscored',
                    ats: 'greenhouse',
                    company: { name: 'UnscoredCo' },
                    role: { title: 'Role Unscored' },
                    skills: { extractionSource: 'gemini' },
                    applyUrl: 'https://boards.greenhouse.io/unscored/1'
                },
                {
                    _id: 'job_good',
                    ats: 'greenhouse',
                    company: { name: 'GoodCo' },
                    role: { title: 'Role Good' },
                    skills: { extractionSource: 'deterministic' },
                    applyUrl: 'https://boards.greenhouse.io/good/1'
                },
                {
                    _id: 'job_low',
                    ats: 'greenhouse',
                    company: { name: 'LowCo' },
                    role: { title: 'Role Low' },
                    skills: { extractionSource: 'deterministic' },
                    applyUrl: 'https://boards.greenhouse.io/low/1'
                }
            ],
            pagination: { page: 1, limit: 10, total: 4, totalPages: 1 }
        });
        jobsApi.listSubmissions.mockResolvedValue({ submissions: [] });
        matchingApi.listMatches.mockResolvedValue({
            matches: [
                { _id: 'm_weak', jobId: 'job_weak', score: 15, missingSkills: { required: ['Rust'] } },
                { _id: 'm_good', jobId: 'job_good', score: 60, missingSkills: { required: ['Kubernetes', 'AWS'] } },
                { _id: 'm_low', jobId: 'job_low', score: 35, missingSkills: { required: [] } }
            ]
        });
        matchingApi.runMatching.mockResolvedValue({ matches: [] });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('60% match')).toBeTruthy();
        });

        expect(screen.getByText('60% match').getAttribute('data-match-tier')).toBe('good');
        expect(screen.getByText('35% match').getAttribute('data-match-tier')).toBe('low');
        expect(screen.getByText('15% match').getAttribute('data-match-tier')).toBe('weak');
        expect(screen.getByText('Not scored').getAttribute('data-match-tier')).toBe('unscored');

        expect(screen.getByText(/Low match — apply with caution/i)).toBeTruthy();
        expect(screen.getByText(/Weak match — not recommended/i)).toBeTruthy();
        expect(screen.getByText('Kubernetes')).toBeTruthy();
        expect(screen.getByText('AWS')).toBeTruthy();
        expect(screen.getByText('No missing required skills')).toBeTruthy();

        const goodReviewLink = screen.getAllByRole('link', { name: 'Yes, review application' })[0];
        expect(goodReviewLink.getAttribute('href')).toBe('/applications/job_good');

        const jobsSection = screen.getByLabelText('Discovered jobs');
        const headings = within(jobsSection).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
        expect(headings).toEqual(['Role Good', 'Role Low', 'Role Weak', 'Role Unscored']);

        fireEvent.click(screen.getByRole('button', { name: 'Score this job' }));
        await waitFor(() => {
            expect(matchingApi.runMatching).toHaveBeenCalledWith({ jobIds: ['job_unscored'], minScore: 0 });
        });

        const skipButtons = screen.getAllByRole('button', { name: 'Skip' });
        fireEvent.click(skipButtons[0]);
        expect(screen.queryByText('GoodCo')).toBeNull();
    });
});
