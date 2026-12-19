const pdfParse = require('pdf-parse');
const { generateInterviewReport, generateResumePdf } = require('../services/ai.service');
const interviewReportModel = require('../models/interviewReport.model');
const userModel = require('../models/user.model');
const {
    JobDescriptionError,
    extractJobDescriptionFromUrl
} = require('../services/job-description.service');

/**
 * @description Generate an interview report from pasted job details or a public job link.
 */
async function generateInterviewReportController(req, res) {
    let user;
    try {
        user = await userModel.findById(req.user.id);
    } catch (error) {
        console.error('Could not load the user for interview report generation:', error);
        return res.status(500).json({ message: 'Could not load your profile. Check the backend database connection.' });
    }

    if (!user) {
        return res.status(404).json({ message: 'User not found' });
    }

    const { selfDescription } = req.body;
    const submittedDescription = typeof req.body.jobDescription === 'string'
        ? req.body.jobDescription.trim()
        : '';
    const jobUrl = typeof req.body.jobUrl === 'string' ? req.body.jobUrl.trim() : '';

    if (Boolean(submittedDescription) === Boolean(jobUrl)) {
        return res.status(400).json({ message: 'Provide either a job description or a job posting link.' });
    }

    let jobDescription = submittedDescription;
    if (jobUrl) {
        try {
            jobDescription = await extractJobDescriptionFromUrl(jobUrl);
        } catch (error) {
            if (error instanceof JobDescriptionError) {
                return res.status(error.statusCode).json({ message: error.message });
            }
            console.error('Unexpected error while reading the job posting:', error);
            return res.status(502).json({ message: 'Could not read that job posting. Paste the description instead.' });
        }
    }

    let resumeText = '';
    if (req.file) {
        try {
            const parser = new pdfParse.PDFParse({ data: Uint8Array.from(req.file.buffer) });
            try {
                const resumeContent = await parser.getText();
                resumeText = resumeContent.text.trim();
            } finally {
                await parser.destroy();
            }
        } catch (error) {
            console.error('Could not parse the uploaded resume PDF:', error);
            return res.status(400).json({ message: 'Could not read that PDF. Upload a valid resume PDF and try again.' });
        }

        if (!resumeText) {
            return res.status(400).json({
                message: 'No text could be extracted from that PDF. Upload a text-based PDF or provide a self-description.'
            });
        }
    }

    let interviewReportByAi;
    try {
        interviewReportByAi = await generateInterviewReport({
            resume: resumeText,
            selfDescription,
            jobDescription
        });
    } catch (error) {
        console.error('AI interview report generation failed:', error);
        return res.status(502).json({
            message: 'AI report generation failed. Check the Gemini configuration and backend logs.'
        });
    }

    let interviewReport;
    try {
        interviewReport = await interviewReportModel.create({
            user: req.user.id,
            resume: resumeText,
            jobUrl: jobUrl || undefined,
            selfDescription,
            jobDescription,
            ...interviewReportByAi
        });
    } catch (error) {
        console.error('Could not save the generated interview report:', error);
        return res.status(500).json({ message: 'The report was generated but could not be saved. Check the database logs.' });
    }

    if (req.file) {
        const skills = [];
        const seenSkills = new Set();
        for (const skill of [...(user.skills || []), ...interviewReportByAi.resumeSkills]) {
            const normalizedSkill = skill.trim().replace(/\s+/g, ' ');
            const skillKey = normalizedSkill.toLowerCase();
            if (normalizedSkill && !seenSkills.has(skillKey)) {
                seenSkills.add(skillKey);
                skills.push(normalizedSkill);
            }
        }

        user.skills = skills;
        try {
            await user.save();
        } catch (error) {
            console.error('Could not save the extracted profile skills:', error);
            return res.status(500).json({ message: 'The report was saved, but profile skills could not be updated.' });
        }
    }

    res.status(201).json({
        message: "Interview report generated successfully",
        interviewReport,
        profileSkills: user.skills
    });
}

/**
 * @description Controller to get the interview report by interview ID.
 */
async function getInterviewReportController(req, res) {
    const { interviewId } = req.params;

    const interviewReport = await interviewReportModel.findOne({ _id: interviewId, user: req.user.id });

    if (!interviewReport) {
        return res.status(404).json({
            message: "Interview report not found"
        });
    }

    res.status(200).json({
        message: "Interview report fetched successfully",
        interviewReport
    });
}

/**
 * @description Controller to get all interview reports of the logged in user.
 */
async function getAllInterviewReportsController(req, res) {
    const interviewReports = await interviewReportModel
        .find({ user: req.user.id })
        .sort({ createdAt: -1 })
        .select('-resume -selfDescription -jobDescription -__v -technicalQuestions -behavioralQuestions -skillGaps -preparationPlan');

    res.status(200).json({
        message: "Interview reports fetched successfully",
        interviewReports
    });
}


/**
 * @description Controller to generate a PDF of the interview report.
*/
async function generateResumePdfController(req, res) {
    const { interviewReportId } = req.params;

    const interviewReport = await interviewReportModel.findOne({
        _id: interviewReportId,
        user: req.user.id
    });

    if (!interviewReport) {
        return res.status(404).json({
            message: "Interview report not found"
        });
    }

    const {resume, selfDescription, jobDescription } = interviewReport;
    if (![resume, selfDescription].some((value) => typeof value === 'string' && value.trim())) {
        return res.status(400).json({
            message: "This report has no resume text or self-description to create a resume from."
        });
    }

    let pdfBuffer;
    try {
        pdfBuffer = await generateResumePdf({ resume, selfDescription, jobDescription });
    } catch (error) {
        console.error('Could not generate the resume PDF:', error);
        return res.status(502).json({
            message: 'Resume generation failed. Check the Gemini configuration and backend logs.'
        });
    }

    res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="resume_${interviewReportId}.pdf"`,
    });
    return res.status(200).send(pdfBuffer);
}

    module.exports = {
        generateInterviewReportController, getInterviewReportController, getAllInterviewReportsController, generateResumePdfController
    };