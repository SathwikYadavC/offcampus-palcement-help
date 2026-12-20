import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import MyResumesPage from '../src/features/resumes/pages/MyResumesPage.jsx';
import * as resumesApi from '../src/features/resumes/services/resumes.api.js';

vi.mock('../src/features/resumes/services/resumes.api.js', () => ({
    listResumes: vi.fn(),
    downloadResumePdf: vi.fn(),
    deleteResume: vi.fn()
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('MyResumesPage', () => {
    it('renders resume items, Download PDF, Delete, and pagination', async () => {
        resumesApi.listResumes.mockResolvedValue({
            resumes: [{
                _id: 'tr_1',
                jobId: 'job_1',
                targetRole: { title: 'Backend Engineer', company: 'Acme' },
                metadata: { generatedAt: '2026-12-19T12:00:00Z' },
                pdf: { bytes: 145408 }
            }],
            pagination: { page: 1, limit: 20, total: 25, totalPages: 2 }
        });

        resumesApi.downloadResumePdf.mockResolvedValue({
            blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
            filename: 'Olivia_Smith_Acme_Backend_Engineer.pdf'
        });

        const createObjectURLSpy = vi.fn(() => 'blob:mock-url');
        window.URL.createObjectURL = createObjectURLSpy;
        window.URL.revokeObjectURL = vi.fn();

        const createdAnchors = [];
        const origCreateElement = document.createElement.bind(document);
        const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'a') {
                el.click = vi.fn();
                createdAnchors.push(el);
            }
            return el;
        });

        render(<MemoryRouter><MyResumesPage /></MemoryRouter>);

        await waitFor(() => {
            expect(screen.getByText('Backend Engineer — Acme')).toBeTruthy();
        });
        expect(screen.getByRole('button', { name: 'Download PDF' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Previous' }).disabled).toBe(true);
        expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(false);

        fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));

        await waitFor(() => {
            expect(resumesApi.downloadResumePdf).toHaveBeenCalledWith('job_1');
            expect(createObjectURLSpy).toHaveBeenCalled();
            expect(createdAnchors.length).toBe(1);
            expect(createdAnchors[0].download).toBe('Olivia_Smith_Acme_Backend_Engineer.pdf');
        });

        createElementSpy.mockRestore();
    });

    it('renders empty state when resumes is empty', async () => {
        resumesApi.listResumes.mockResolvedValue({
            resumes: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 }
        });

        render(<MemoryRouter><MyResumesPage /></MemoryRouter>);

        await waitFor(() => {
            expect(screen.getByText('No tailored resumes yet')).toBeTruthy();
        });
    });
});
