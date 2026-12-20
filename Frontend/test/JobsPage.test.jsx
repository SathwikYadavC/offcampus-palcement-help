import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import JobsPage from '../src/features/jobs/pages/JobsPage.jsx';
import * as jobsApi from '../src/features/jobs/services/jobs.api.js';
import * as jobFinderApi from '../src/features/job-finder/services/jobFinder.api.js';
import * as matchingApi from '../src/features/matching/services/matching.api.js';
import * as resumeIntelligenceApi from '../src/features/resume-intelligence/services/resumeIntelligence.api.js';
import * as appliedJobsApi from '../src/features/applications/services/appliedJobs.api.js';
import * as resumesApi from '../src/features/resumes/services/resumes.api.js';

vi.mock('../src/features/jobs/services/jobs.api.js', () => ({
    listJobs: vi.fn(),
    discoverJobs: vi.fn()
}));

vi.mock('../src/features/job-finder/services/jobFinder.api.js', () => ({
    findJobLinks: vi.fn()
}));

vi.mock('../src/features/matching/services/matching.api.js', () => ({
    runMatching: vi.fn(),
    listMatches: vi.fn()
}));

vi.mock('../src/features/resume-intelligence/services/resumeIntelligence.api.js', () => ({
    getCandidateProfile: vi.fn()
}));

vi.mock('../src/features/applications/services/appliedJobs.api.js', () => ({
    listAppliedJobs: vi.fn().mockResolvedValue({ items: [] }),
    markJobApplied: vi.fn()
}));

vi.mock('../src/features/resumes/services/resumes.api.js', () => ({
    generateTailoredResume: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('JobsPage', () => {
    it('keeps filters visible for empty custom-location results and clears the location filter', async () => {
        resumeIntelligenceApi.getCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    preferredLocation: { country: 'India', city: 'Bengaluru', remoteOnly: false }
                }
            }
        });
        jobsApi.listJobs.mockResolvedValue({
            jobs: [
                { _id: 'job_one', company: { name: 'OneCo' }, role: { title: 'First role' }, location: { city: 'Bengaluru', country: 'India' } },
                { _id: 'job_two', company: { name: 'TwoCo' }, role: { title: 'Second role' }, location: { city: 'Pune', country: 'India' } },
                { _id: 'job_three', company: { name: 'ThreeCo' }, role: { title: 'Third role' }, location: { city: 'Austin', country: 'USA' } }
            ],
            pagination: { page: 1, limit: 10, total: 30, totalPages: 3 }
        });
        matchingApi.listMatches.mockResolvedValue({
            matches: [
                { _id: 'm_one', jobId: 'job_one', score: 60, missingSkills: { required: [] } },
                { _id: 'm_two', jobId: 'job_two', score: 55, missingSkills: { required: [] } },
                { _id: 'm_three', jobId: 'job_three', score: 35, missingSkills: { required: [] } }
            ]
        });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('First role')).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
        fireEvent.change(screen.getByLabelText('Custom location'), { target: { value: 'Atlantis' } });

        expect(screen.getByRole('complementary', { name: 'Job filters' })).toBeTruthy();
        expect(screen.getByLabelText('Custom location').value).toBe('Atlantis');
        expect(screen.getByText(/No jobs available for 'Atlantis'\./)).toBeTruthy();
        expect(screen.getByText(/Showing\s+0\s+of\s+3 jobs/)).toBeTruthy();
        expect(screen.queryByLabelText('Jobs pagination')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

        await waitFor(() => {
            expect(screen.getByText('First role')).toBeTruthy();
            expect(screen.getByText('Second role')).toBeTruthy();
            expect(screen.getByText('Third role')).toBeTruthy();
        });
        expect(screen.getByText(/Showing\s+3\s+of\s+3 jobs/)).toBeTruthy();
    });

    it('filters jobs by remote and custom location and combines with match tier', async () => {
        resumeIntelligenceApi.getCandidateProfile.mockResolvedValue({
            data: {
                candidateProfile: {
                    preferredLocation: { country: 'India', city: 'Bengaluru', remoteOnly: false }
                }
            }
        });
        jobsApi.listJobs.mockResolvedValue({
            jobs: [
                {
                    _id: 'remote_job',
                    company: { name: 'RemoteCo' },
                    role: { title: 'Remote role' },
                    location: { city: 'Austin', country: 'USA', remote: true }
                },
                {
                    _id: 'india_job',
                    company: { name: 'IndiaCo' },
                    role: { title: 'India role' },
                    location: { city: 'Bengaluru', country: 'India', remote: false }
                },
                {
                    _id: 'usa_job',
                    company: { name: 'UsaCo' },
                    role: { title: 'USA role' },
                    location: { city: 'Austin', country: 'USA', remote: false }
                }
            ],
            pagination: { page: 1, limit: 10, total: 3, totalPages: 1 }
        });
        matchingApi.listMatches.mockResolvedValue({
            matches: [
                { _id: 'm_remote', jobId: 'remote_job', score: 60, missingSkills: { required: [] } },
                { _id: 'm_india', jobId: 'india_job', score: 55, missingSkills: { required: [] } },
                { _id: 'm_usa', jobId: 'usa_job', score: 35, missingSkills: { required: [] } }
            ]
        });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Remote role')).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Remote' }));
        expect(screen.getByText('Remote role')).toBeTruthy();
        expect(screen.queryByText('India role')).toBeNull();

        fireEvent.click(screen.getAllByRole('button', { name: 'All' })[1]);
        fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
        fireEvent.change(screen.getByLabelText('Custom location'), { target: { value: 'Bengaluru' } });
        expect(screen.queryByText('Remote role')).toBeNull();
        expect(screen.getByText('India role')).toBeTruthy();
    });

    it('does not render pagination for an empty filtered list and counts only filtered jobs', async () => {
        jobsApi.listJobs.mockResolvedValue({
            jobs: [
                { _id: 'job_good', company: { name: 'GoodCo' }, role: { title: 'Good role' } },
                { _id: 'job_low', company: { name: 'LowCo' }, role: { title: 'Low role' } }
            ],
            pagination: { page: 1, limit: 10, total: 42, totalPages: 42 }
        });
        matchingApi.listMatches.mockResolvedValue({
            matches: [
                { _id: 'm_good', jobId: 'job_good', score: 60, missingSkills: { required: [] } },
                { _id: 'm_low', jobId: 'job_low', score: 35, missingSkills: { required: [] } }
            ]
        });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Good role')).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Weak' }));

        expect(screen.getByText('No jobs match your current filters.')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Clear filters' })).toBeTruthy();
        expect(screen.getByRole('complementary', { name: 'Job filters' })).toBeTruthy();
        expect(screen.getByText(/Showing\s+0\s+of\s+2 jobs/)).toBeTruthy();
        expect(screen.queryByLabelText('Jobs pagination')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
        await waitFor(() => {
            expect(screen.getByText('Showing 2 of 2 jobs')).toBeTruthy();
        });
        expect(screen.queryByText(/Showing .* of 42 jobs/)).toBeNull();
    });

    it('keeps job matching and external company links without application automation controls', async () => {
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

        expect(screen.getByText('Explicitly required')).toBeTruthy();
        expect(screen.queryByText('Want to apply?')).toBeNull();
        expect(screen.queryByRole('link', { name: /apply manually|review application/i })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
        const extLink = screen.getByRole('link', { name: 'Open job' });
        expect(extLink.getAttribute('href')).toBe('https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/1');
    });

    it('Find jobs for my profile button exists and calls findJobLinks -> discover -> match', async () => {
        jobsApi.listJobs.mockResolvedValue({ jobs: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } });
        matchingApi.listMatches.mockResolvedValue({ matches: [] });
        jobFinderApi.findJobLinks.mockResolvedValue({
            jobs: [
                { title: 'Backend Dev', company: 'Flipkart', location: 'Bengaluru', url: 'https://careers.flipkart.com/1', source: 'flipkart' }
            ]
        });
        jobsApi.discoverJobs.mockResolvedValue({
            listings: [{ _id: 'j1', source: { name: 'flipkart', url: 'https://careers.flipkart.com/1' } }],
            errors: [],
            persisted: 1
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

        expect(screen.queryByRole('button', { name: 'Discover Jobs' })).toBeNull();
        fireEvent.click(screen.getAllByRole('button', { name: 'Find jobs for my profile' })[0]);

        await waitFor(() => {
            expect(jobFinderApi.findJobLinks).toHaveBeenCalledTimes(1);
            expect(jobsApi.discoverJobs).toHaveBeenCalledWith({
                sources: [{ type: 'url', url: 'https://careers.flipkart.com/1' }]
            });
            expect(matchingApi.runMatching).toHaveBeenCalledTimes(1);
            expect(jobsApi.listJobs).toHaveBeenCalledTimes(2);
            expect(matchingApi.listMatches).toHaveBeenCalledTimes(2);
        });

        expect(screen.getByRole('status').textContent).toContain('Found 1 jobs and matched 1.');
    });

    it('filters below 70% threshold by default, shows 100% required-skill or >=70% jobs, and reveals hidden on Show all', async () => {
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
        matchingApi.listMatches.mockResolvedValue({
            matches: [
                { _id: 'm_weak', jobId: 'job_weak', score: 15, missingSkills: { required: ['Rust'] } },
                { _id: 'm_good', jobId: 'job_good', score: 75, missingSkills: { required: ['Kubernetes', 'AWS'] } },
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
            expect(screen.getByText('75% match')).toBeTruthy();
        });

        // job_good (>=70 even with missing required) and job_low (missing.length === 0) are shown;
        // job_weak and job_unscored are hidden by default.
        expect(screen.getByText('Role Good')).toBeTruthy();
        expect(screen.getByText('Role Low')).toBeTruthy();
        expect(screen.queryByText('Role Weak')).toBeNull();
        expect(screen.queryByText('Role Unscored')).toBeNull();
        expect(screen.getByText('2 jobs hidden below 70% match.')).toBeTruthy();

        expect(screen.getByText('75% match').getAttribute('data-match-tier')).toBe('good');
        expect(screen.getByText('35% match').getAttribute('data-match-tier')).toBe('low');

        expect(screen.getAllByRole('link', { name: 'Open job' })[0].getAttribute('href')).toBe('https://boards.greenhouse.io/good/1');

        // Reveal hidden jobs via Show all
        fireEvent.click(screen.getByRole('button', { name: 'Show all' }));

        await waitFor(() => {
            expect(screen.getByText('Role Weak')).toBeTruthy();
            expect(screen.getByText('Role Unscored')).toBeTruthy();
        });

        expect(screen.getByText('15% match').getAttribute('data-match-tier')).toBe('weak');
        expect(screen.getByText('Not scored').getAttribute('data-match-tier')).toBe('unscored');

        expect(screen.queryByText(/Want to apply/i)).toBeNull();
        expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
        expect(screen.getByText('Kubernetes')).toBeTruthy();
        expect(screen.getByText('AWS')).toBeTruthy();
        expect(screen.getByText('No missing required skills')).toBeTruthy();

        const jobsSection = screen.getByLabelText('Discovered jobs');
        const headings = within(jobsSection).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
        expect(headings).toEqual(['Role Good', 'Role Low', 'Role Weak', 'Role Unscored']);

        fireEvent.click(screen.getByRole('button', { name: 'Score this job' }));
        await waitFor(() => {
            expect(matchingApi.runMatching).toHaveBeenCalledWith({ jobIds: ['job_unscored'], minScore: 0 });
        });

    });

    it('renders Tailor Resume and Mark as Applied, handles applied state, and omits auto-apply prompts', async () => {
        resumeIntelligenceApi.getCandidateProfile.mockResolvedValue({ data: { candidateProfile: {} } });
        jobsApi.listJobs.mockResolvedValue({
            jobs: [
                {
                    _id: 'job_1',
                    company: { name: 'AlphaCo' },
                    role: { title: 'Node Developer' },
                    source: { name: 'Remotive' },
                    applyUrl: 'https://alpha.example.com/1'
                },
                {
                    _id: 'job_2',
                    company: { name: 'BetaCo' },
                    role: { title: 'React Developer' },
                    source: { name: 'Jobicy' },
                    applyUrl: 'https://beta.example.com/2'
                }
            ],
            pagination: { page: 1, limit: 10, total: 2, totalPages: 1 }
        });
        matchingApi.listMatches.mockResolvedValue({ matches: [] });
        matchingApi.runMatching.mockResolvedValue({ matches: [{ _id: 'm1', jobId: 'job_1', score: 75, missingSkills: { required: [] } }] });
        resumesApi.generateTailoredResume.mockResolvedValue({ success: true });
        appliedJobsApi.listAppliedJobs.mockResolvedValue({
            items: [{ jobId: 'job_2', appliedAt: '2026-12-19T00:00:00.000Z' }]
        });
        appliedJobsApi.markJobApplied.mockResolvedValue({
            appliedJob: { jobId: 'job_1', appliedAt: '2026-12-20T00:00:00.000Z' }
        });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Show all' })).toBeTruthy();
        });
        fireEvent.click(screen.getByRole('button', { name: 'Show all' }));

        await waitFor(() => {
            expect(screen.getByText('Node Developer')).toBeTruthy();
        });

        expect(screen.queryByText(/Want to apply\?/i)).toBeNull();
        expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
        expect(screen.queryByText(/Auto-apply warning/i)).toBeNull();

        // job_2 is already applied
        expect(screen.getByText(/Applied on/i)).toBeTruthy();

        const tailorButtons = screen.getAllByRole('button', { name: 'Tailor Resume' });
        fireEvent.click(tailorButtons[0]);
        await waitFor(() => {
            expect(matchingApi.runMatching).toHaveBeenCalledWith({ jobIds: ['job_1'], minScore: 0 });
            expect(resumesApi.generateTailoredResume).toHaveBeenCalledWith('job_1');
        });
        expect(screen.getByText('Resume ready — go to My Resumes')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Mark as Applied' }));
        await waitFor(() => {
            expect(appliedJobsApi.markJobApplied).toHaveBeenCalledWith({
                jobId: 'job_1',
                deadlineAt: undefined,
                source: 'Remotive',
                applyUrl: 'https://alpha.example.com/1'
            });
        });
    });

    it('handles persisted findJobLinks response, empty state Try again, and visible API error', async () => {
        jobsApi.listJobs.mockResolvedValue({ jobs: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } });
        matchingApi.listMatches.mockResolvedValue({ matches: [] });
        jobFinderApi.findJobLinks
            .mockRejectedValueOnce({ response: { data: { message: 'All configured job sources failed to respond.' } } })
            .mockResolvedValueOnce({ jobs: [], diagnostics: { successfulSources: ['remotive'], failedSources: [] } })
            .mockResolvedValueOnce({
                jobs: [{ _id: 'j_persisted', role: { title: 'Node Dev' }, company: { name: 'Alpha' } }],
                matched: 1,
                diagnostics: { successfulSources: ['remotive'], failedSources: [] }
            });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'No jobs discovered yet' })).toBeTruthy();
        });

        // 1. Error is visible
        fireEvent.click(screen.getAllByRole('button', { name: 'Find jobs for my profile' })[0]);
        await waitFor(() => {
            expect(screen.getByRole('alert').textContent).toContain('All configured job sources failed to respond.');
        });

        // 2. Empty result shows Try again
        fireEvent.click(screen.getAllByRole('button', { name: 'Find jobs for my profile' })[0]);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'No jobs found for your current search preferences' })).toBeTruthy();
        });

        // 3. Retry with persisted jobs refreshes directly without calling discoverJobs
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        await waitFor(() => {
            expect(screen.getByRole('status').textContent).toContain('Found 1 jobs and matched 1.');
        });
        expect(jobsApi.discoverJobs).not.toHaveBeenCalled();
    });

    it('shows target-role empty state and handles missing target role', async () => {
        resumeIntelligenceApi.getCandidateProfile.mockResolvedValue({
            data: { candidateProfile: { targetJobProfiles: [{ targetTitle: 'Full Stack Developer' }] } }
        });
        jobsApi.listJobs.mockResolvedValue({
            jobs: [],
            targetRole: 'Full Stack Developer',
            targetRoleMissing: false,
            pagination: { page: 1, limit: 10, total: 0, totalPages: 0 }
        });
        matchingApi.listMatches.mockResolvedValue({ matches: [] });
        jobFinderApi.findJobLinks.mockResolvedValue({ jobs: [] });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Target Role: Full Stack Developer')).toBeTruthy();
        });

        fireEvent.click(screen.getAllByRole('button', { name: 'Find jobs for my profile' })[0]);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'No jobs found for Full Stack Developer right now.' })).toBeTruthy();
        });

        cleanup();
        jobsApi.listJobs.mockResolvedValue({
            jobs: [],
            targetRole: null,
            targetRoleMissing: true,
            pagination: { page: 1, limit: 10, total: 0, totalPages: 0 }
        });

        render(
            <MemoryRouter>
                <JobsPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Set your Expected Job Role' })).toBeTruthy();
        });
        expect(screen.getByRole('link', { name: 'Go to Dashboard' }).getAttribute('href')).toBe('/dashboard');
    });
});
