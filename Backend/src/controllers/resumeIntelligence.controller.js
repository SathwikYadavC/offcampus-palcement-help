const pdfParse = require('pdf-parse');
const { z } = require('zod');
const {
    analyzeResume,
    ResumeIntelligenceError
} = require('../agents/resumeIntelligence.agent');
const {
    upsertCandidateProfile,
    updatePreferredLocation,
    updateCandidateProfileSections
} = require('../services/candidateProfile.service');
const CandidateProfileModel = require('../models/candidateProfile.model');

const preferredLocationPatchSchema = z.object({
    preferredLocation: z.object({
        country: z.string().trim().optional(),
        city: z.string().trim().optional(),
        remoteOnly: z.boolean().optional()
    })
});

const profileSectionPatchSchema = z.object({
    personalInfo: z.record(z.string(), z.any()).optional(),
    summary: z.string().nullable().optional(),
    professionalDetails: z.record(z.string(), z.any()).optional(),
    skills: z.record(z.string(), z.any()).optional(),
    skillDetails: z.array(z.record(z.string(), z.any())).optional(),
    experience: z.array(z.record(z.string(), z.any())).optional(),
    education: z.array(z.record(z.string(), z.any())).optional(),
    projects: z.array(z.record(z.string(), z.any())).optional(),
    certifications: z.array(z.string()).optional(),
    certificationDetails: z.array(z.record(z.string(), z.any())).optional(),
    achievements: z.array(z.record(z.string(), z.any())).optional(),
    additionalInfo: z.record(z.string(), z.any()).optional(),
    targetJobProfiles: z.array(z.record(z.string(), z.any())).optional(),
    preferredLocation: z.object({
        country: z.string().trim().optional(),
        city: z.string().trim().optional(),
        remoteOnly: z.boolean().optional()
    }).optional()
});

async function extractTextFromPdfBuffer(buffer) {
    const parser = new pdfParse.PDFParse({ data: Uint8Array.from(buffer) });
    try {
        const result = await parser.getText();
        return typeof result?.text === 'string' ? result.text.trim() : '';
    } finally {
        await parser.destroy();
    }
}

function isPdfFile(file) {
    if (!file) return false;
    const mime = String(file.mimetype || '').toLowerCase();
    const name = String(file.originalname || '').toLowerCase();
    return mime === 'application/pdf' || name.endsWith('.pdf');
}

/**
 * Factory for creating the resume analysis controller with injectable
 * dependencies to support unit/API testing without real DB or Gemini calls.
 */
function createResumeIntelligenceController({
    extractPdfText = extractTextFromPdfBuffer,
    analyzeResumeFn = analyzeResume,
    upsertProfileFn = upsertCandidateProfile,
    updatePreferredLocationFn = updatePreferredLocation,
    updateProfileSectionsFn = updateCandidateProfileSections,
    candidateProfileModel = CandidateProfileModel
} = {}) {
    async function analyzeResumeController(req, res) {
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                message: 'Please upload a PDF resume file.'
            });
        }

        if (!isPdfFile(req.file)) {
            return res.status(400).json({
                success: false,
                message: 'Only PDF resume files are supported.'
            });
        }

        let resumeText;
        try {
            resumeText = await extractPdfText(req.file.buffer);
        } catch (error) {
            console.error('Failed to parse uploaded resume PDF:', error.message);
            return res.status(400).json({
                success: false,
                message: 'Could not read that PDF. Upload a valid resume PDF and try again.'
            });
        }

        if (!resumeText || !resumeText.trim()) {
            return res.status(400).json({
                success: false,
                message: 'No text could be extracted from that PDF. Upload a text-based PDF and try again.'
            });
        }

        const selfDescription = typeof req.body?.selfDescription === 'string'
            ? req.body.selfDescription.trim()
            : '';

        let extractedProfile;
        try {
            extractedProfile = await analyzeResumeFn({
                resumeText,
                selfDescription
            });
        } catch (error) {
            if (error instanceof ResumeIntelligenceError) {
                return res.status(error.statusCode).json({
                    success: false,
                    message: error.message
                });
            }
            console.error('Unexpected resume analysis error:', error.message);
            return res.status(502).json({
                success: false,
                message: 'Failed to analyze resume.'
            });
        }

        try {
            const { candidateProfile, conflicts } = await upsertProfileFn({
                userId: req.user.id,
                extractedProfile
            });

            return res.status(200).json({
                success: true,
                message: 'Resume analyzed successfully',
                data: {
                    candidateProfile,
                    missingFields: candidateProfile.missingFields ?? extractedProfile.missingFields,
                    confidence: candidateProfile.confidence ?? extractedProfile.confidence,
                    conflicts: conflicts ?? []
                }
            });
        } catch (error) {
            console.error('Failed to persist candidate profile:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Resume was analyzed but could not be saved to your profile.'
            });
        }
    }

    async function getCandidateProfileController(req, res) {
        try {
            const candidateProfile = await candidateProfileModel.findOne({ user: req.user.id });
            if (!candidateProfile) {
                return res.status(404).json({
                    success: false,
                    message: 'Candidate profile not found'
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Candidate profile fetched successfully',
                data: {
                    candidateProfile,
                    missingFields: candidateProfile.missingFields ?? [],
                    confidence: candidateProfile.confidence ?? 0,
                    conflicts: candidateProfile.conflicts ?? []
                }
            });
        } catch (error) {
            console.error('Failed to fetch candidate profile:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not load candidate profile.'
            });
        }
    }

    async function updatePreferredLocationController(req, res) {
        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required'
            });
        }

        const bodyKeys = req.body && typeof req.body === 'object' ? Object.keys(req.body) : [];
        const isLocationOnly = bodyKeys.length === 1 && bodyKeys[0] === 'preferredLocation';

        if (isLocationOnly) {
            const parsed = preferredLocationPatchSchema.safeParse(req.body);
            if (!parsed.success) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid preferred location.',
                    errors: parsed.error.flatten()
                });
            }

            try {
                const profile = await updatePreferredLocationFn({
                    userId: req.user.id,
                    preferredLocation: parsed.data.preferredLocation,
                    candidateProfileModel
                });
                if (!profile) {
                    return res.status(404).json({
                        success: false,
                        message: 'Candidate profile not found'
                    });
                }

                return res.status(200).json({
                    success: true,
                    profile,
                    data: { candidateProfile: profile }
                });
            } catch (error) {
                console.error('Failed to update preferred location:', error.message);
                return res.status(500).json({
                    success: false,
                    message: 'Could not update preferred location.'
                });
            }
        }

        const parsedSections = profileSectionPatchSchema.safeParse(req.body ?? {});
        if (!parsedSections.success || Object.keys(parsedSections.data).length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid profile update payload.'
            });
        }

        try {
            const profile = await updateProfileSectionsFn({
                userId: req.user.id,
                updates: parsedSections.data,
                candidateProfileModel
            });
            if (!profile) {
                return res.status(404).json({
                    success: false,
                    message: 'Candidate profile not found'
                });
            }

            return res.status(200).json({
                success: true,
                profile,
                data: { candidateProfile: profile }
            });
        } catch (error) {
            console.error('Failed to update candidate profile:', error.message);
            return res.status(500).json({
                success: false,
                message: 'Could not update candidate profile.'
            });
        }
    }

    return {
        analyzeResumeController,
        getCandidateProfileController,
        updatePreferredLocationController
    };
}

const defaultController = createResumeIntelligenceController();

module.exports = {
    createResumeIntelligenceController,
    extractTextFromPdfBuffer,
    analyzeResumeController: defaultController.analyzeResumeController,
    getCandidateProfileController: defaultController.getCandidateProfileController,
    updatePreferredLocationController: defaultController.updatePreferredLocationController
};
