const mongoose = require('mongoose');

const experienceSchema = new mongoose.Schema({
    company: { type: String, required: true, trim: true },
    role: { type: String, required: true, trim: true },
    employmentType: { type: String, default: null, trim: true },
    location: { type: String, default: null, trim: true },
    startDate: { type: String, default: null },
    endDate: { type: String, default: null },
    currentlyWorking: { type: Boolean, default: false },
    description: { type: [String], default: [] },
    detailedDescription: { type: String, default: '' },
    responsibilities: { type: [String], default: [] },
    achievements: { type: [String], default: [] },
    technologies: { type: [String], default: [] },
    tools: { type: [String], default: [] },
    skillsDemonstrated: { type: [String], default: [] },
    quantifiableResults: { type: [String], default: [] },
    additionalContext: { type: String, default: '' }
}, { _id: false });

const educationSchema = new mongoose.Schema({
    institution: { type: String, required: true, trim: true },
    degree: { type: String, required: true, trim: true },
    fieldOfStudy: { type: String, default: null },
    startYear: { type: mongoose.Schema.Types.Mixed, default: null },
    graduationYear: { type: mongoose.Schema.Types.Mixed, default: null },
    currentlyStudying: { type: Boolean, default: false },
    grade: { type: String, default: null },
    coursework: { type: [String], default: [] },
    description: { type: String, default: '' }
}, { _id: false });

const projectSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    projectType: { type: String, default: null, trim: true },
    overview: { type: String, default: '' },
    description: { type: String, default: '' },
    problemSolved: { type: String, default: '' },
    personalImplementation: { type: String, default: '' },
    responsibilities: { type: [String], default: [] },
    architecture: { type: String, default: '' },
    technologies: { type: [String], default: [] },
    tools: { type: [String], default: [] },
    keyFeatures: { type: [String], default: [] },
    challenges: { type: String, default: '' },
    solutions: { type: String, default: '' },
    results: { type: String, default: '' },
    url: { type: String, default: null },
    liveUrl: { type: String, default: null },
    startDate: { type: String, default: null },
    completionDate: { type: String, default: null },
    isTeamProject: { type: Boolean, default: false },
    teamSize: { type: Number, default: null }
}, { _id: false });

const certificationDetailSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    issuer: { type: String, default: null, trim: true },
    issueDate: { type: String, default: null, trim: true },
    expirationDate: { type: String, default: null, trim: true },
    credentialId: { type: String, default: null, trim: true },
    credentialUrl: { type: String, default: null, trim: true },
    description: { type: String, default: '' }
}, { _id: false });

const achievementSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    date: { type: String, default: null, trim: true },
    organization: { type: String, default: null, trim: true },
    metrics: { type: String, default: '' }
}, { _id: false });

const skillDetailSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    category: { type: String, default: 'technical', trim: true },
    proficiency: { type: String, default: null, trim: true },
    yearsOfExperience: { type: Number, default: null },
    source: { type: String, default: null, trim: true }
}, { _id: false });

const targetJobProfileSchema = new mongoose.Schema({
    targetTitle: { type: String, required: true, trim: true },
    alternativeTitles: { type: [String], default: [] },
    careerDirection: { type: String, default: '' },
    preferredIndustries: { type: [String], default: [] },
    preferredCompanies: { type: [String], default: [] },
    preferredLocations: { type: [String], default: [] },
    workMode: { type: String, enum: ['remote', 'hybrid', 'onsite', 'any'], default: 'any' },
    minSalary: { type: Number, default: null },
    maxSalary: { type: Number, default: null },
    employmentType: { type: String, default: null, trim: true },
    experienceLevel: { type: String, default: null, trim: true },
    preferredTechnologies: { type: [String], default: [] },
    requiredSkills: { type: [String], default: [] },
    desirableSkills: { type: [String], default: [] },
    skillsToDevelop: { type: [String], default: [] },
    careerObjectives: { type: String, default: '' },
    jobDescriptionPreferences: { type: String, default: '' }
}, { _id: false });

const profileConflictSchema = new mongoose.Schema({
    field: { type: String, required: true },
    verifiedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    extractedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    detectedAt: { type: Date, default: Date.now }
}, { _id: false });

const preferredLocationSchema = new mongoose.Schema({
    country: { type: String, default: null, trim: true },
    city: { type: String, default: null, trim: true },
    remoteOnly: { type: Boolean, default: false }
}, { _id: false });

const candidateProfileSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'users',
        required: true,
        unique: true
    },
    personalInfo: {
        fullName: { type: String, default: null },
        email: { type: String, default: null },
        phone: { type: String, default: null },
        location: { type: String, default: null },
        city: { type: String, default: null },
        state: { type: String, default: null },
        country: { type: String, default: null },
        linkedin: { type: String, default: null },
        github: { type: String, default: null },
        portfolio: { type: String, default: null },
        website: { type: String, default: null },
        additionalLinks: { type: [String], default: [] }
    },
    summary: { type: String, default: null },
    professionalDetails: {
        yearsOfExperience: { type: Number, default: null },
        currentJobTitle: { type: String, default: null },
        previousJobTitles: { type: [String], default: [] },
        background: { type: String, default: '' },
        areasOfExpertise: { type: [String], default: [] },
        careerAchievements: { type: [String], default: [] },
        industryExperience: { type: [String], default: [] }
    },
    skills: {
        technical: { type: [String], default: [] },
        soft: { type: [String], default: [] },
        tools: { type: [String], default: [] },
        languages: { type: [String], default: [] },
        frameworks: { type: [String], default: [] },
        libraries: { type: [String], default: [] },
        databases: { type: [String], default: [] },
        cloudPlatforms: { type: [String], default: [] },
        devopsTools: { type: [String], default: [] },
        testingTools: { type: [String], default: [] },
        software: { type: [String], default: [] },
        domainSpecific: { type: [String], default: [] }
    },
    skillDetails: { type: [skillDetailSchema], default: [] },
    experience: { type: [experienceSchema], default: [] },
    education: { type: [educationSchema], default: [] },
    projects: { type: [projectSchema], default: [] },
    certifications: { type: [String], default: [] },
    certificationDetails: { type: [certificationDetailSchema], default: [] },
    achievements: { type: [achievementSchema], default: [] },
    additionalInfo: {
        awards: { type: [String], default: [] },
        publications: { type: [String], default: [] },
        research: { type: [String], default: [] },
        openSource: { type: [String], default: [] },
        volunteer: { type: [String], default: [] },
        languagesKnown: { type: [String], default: [] },
        memberships: { type: [String], default: [] },
        other: { type: String, default: '' }
    },
    targetJobProfiles: { type: [targetJobProfileSchema], default: [] },
    missingFields: { type: [String], default: [] },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    preferredLocation: { type: preferredLocationSchema, default: undefined },
    verifiedFields: { type: [String], default: [] },
    conflicts: { type: [profileConflictSchema], default: [] },
    lastAnalyzedAt: { type: Date, default: Date.now }
}, {
    timestamps: true
});

const CandidateProfileModel = mongoose.model('CandidateProfile', candidateProfileSchema);

module.exports = CandidateProfileModel;
