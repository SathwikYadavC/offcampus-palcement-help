const mongoose = require('mongoose');


/**
 * - job description schema : string
 * - job posting url : string
 * - resume text : string
 * - resume skills : [String]
 * - Self Description : String
 * 
 * - match Score : Number
 * 
 * - Technical Questions : 
 *      [{
 *          question: "",
 *         answer: "",
 *         intention: ""
 *      }]
 * - Behavioral Questions
 *      [{
 *          question: "",
 *         answer: "",
 *         intention: ""
 *      }]
 * - Skill Gaps : [{
 *         skill: "",
 *         severity: {
 *          type : STring,
 *          enum : ["low", "medium", "high"] 
 *          },
 * }]
 * - preparation plan : [{
 *             day: Number,
 *             focus: String,
 *              tasks: [String]
 * 
 * }]
 * 
 */

const technicalQuestionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: [true, "Technique Question is required"],
    },
    intention: {
        type: String,
        required: [true, "Intention is required"],
    },
    answer: {
        type: String,
        required: [true, "Answer is required"],
    }
},{
    _id: false
})

const behavioralQuestionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: [true, "Technique Question is required"],
    },
    intention: {
        type: String,
        required: [true, "Intention is required"],
    },
    answer: {
        type: String,
        required: [true, "Answer is required"],
    }
},{
    _id: false
})

const skillGapSchema = new mongoose.Schema({
    skill: {
        type: String,
        required: [true, "Skill is required"],
    },
    severity: {
        type: String,
        enum: ["low", "medium", "high"],
        required: [true, "Severity is required"],
    }
},{
    _id: false
})

const preparationPlanSchema = new mongoose.Schema({
    day: {
        type: Number,
        required: [true, "Day is required"],
    },
    focus: {
        type: String,
        required: [true, "Focus is required"],
    },
    tasks: [{
        type: [String],
        required: [true, "Tasks are required"],
    }]
},{
    _id: false
})

const interviewReportSchema = new mongoose.Schema({
    jobDescription: {
        type: String,
        required: [true, "Job Description is required"]
    },
    jobUrl: {
        type: String
    },
    resume: {
        type: String
    },
    resumeSkills: {
        type: [String],
        default: []
    },
    selfDescription: {
        type: String
    },
    matchScore: {
        type: Number,
        min: 0,
        max: 100
    },
    technicalQuestions: [technicalQuestionSchema],
    behavioralQuestions: [behavioralQuestionSchema],
    skillGaps: [skillGapSchema],
    preparationPlan: [preparationPlanSchema],
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
    }
},{
    timestamps: true
})

const InterviewReportModel = mongoose.model('InterviewReport', interviewReportSchema);

module.exports = InterviewReportModel;