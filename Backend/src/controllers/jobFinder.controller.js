const CandidateProfileModel = require('../models/candidateProfile.model');
const { findJobLinksForProfile } = require('../agents/jobFinder.agent');

function createJobFinderController({
    candidateProfileModel = CandidateProfileModel,
    findJobLinksFn = findJobLinksForProfile
} = {}) {
    async function findJobs(req, res) {
        try {
            const query = candidateProfileModel.findOne({ user: req.user.id });
            const profile = query && typeof query.lean === 'function' ? await query.lean() : await query;

            if (!profile) {
                return res.status(404).json({
                    success: false,
                    message: 'Candidate profile not found. Please upload your resume first.'
                });
            }

            const result = await findJobLinksFn(profile);
            return res.status(200).json({
                success: true,
                jobs: result.jobs || [],
                query: result.query
            });
        } catch (error) {
            console.error('AI job finder failed:', error.message);
            return res.status(502).json({
                success: false,
                message: 'Could not find job links for your profile right now.'
            });
        }
    }

    return {
        findJobs
    };
}

const defaultController = createJobFinderController();

module.exports = {
    createJobFinderController,
    ...defaultController
};
