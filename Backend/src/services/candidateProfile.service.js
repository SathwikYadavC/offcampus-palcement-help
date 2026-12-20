const CandidateProfileModel = require('../models/candidateProfile.model');
const UserModel = require('../models/user.model');

const TRACKED_VERIFIED_PATHS = [
    'personalInfo.fullName',
    'personalInfo.email',
    'personalInfo.phone',
    'personalInfo.location',
    'personalInfo.linkedin',
    'personalInfo.github',
    'personalInfo.portfolio',
    'summary',
    'skills.technical',
    'skills.soft',
    'skills.tools',
    'skills.languages',
    'experience',
    'education',
    'projects',
    'certifications'
];

function getByPath(obj, path) {
    return path.split('.').reduce((acc, key) => (acc != null ? acc[key] : undefined), obj);
}

function setByPath(obj, path, value) {
    const parts = path.split('.');
    let current = obj;
    for (let i = 0; i < parts.length - 1; i += 1) {
        if (!current[parts[i]] || typeof current[parts[i]] !== 'object') {
            current[parts[i]] = {};
        }
        current = current[parts[i]];
    }
    current[parts[parts.length - 1]] = value;
}

function hasMeaningfulValue(value) {
    if (value === null || value === undefined) {
        return false;
    }
    if (typeof value === 'string') {
        return value.trim().length > 0;
    }
    if (Array.isArray(value)) {
        return value.length > 0;
    }
    return true;
}

function valuesEqual(a, b) {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Upserts a candidate profile for the authenticated user without overwriting
 * manually verified fields. Any conflict between verified and newly extracted
 * values is recorded in `conflicts` for user review.
 */
async function upsertCandidateProfile({
    userId,
    extractedProfile,
    candidateProfileModel = CandidateProfileModel,
    userModel = UserModel
}) {
    if (!userId) {
        throw new Error('userId is required to save a candidate profile.');
    }

    const existing = await candidateProfileModel.findOne({ user: userId });

    if (!existing) {
        const createdProfile = await candidateProfileModel.create({
            user: userId,
            ...extractedProfile,
            verifiedFields: [],
            conflicts: [],
            lastAnalyzedAt: new Date()
        });

        await syncUserSkills(userId, extractedProfile.skills, userModel);

        return {
            candidateProfile: createdProfile,
            conflicts: [],
            created: true
        };
    }

    const verifiedSet = new Set(existing.verifiedFields || []);
    const existingPlain = typeof existing.toObject === 'function' ? existing.toObject() : { ...existing };
    const conflicts = [];

    for (const fieldPath of TRACKED_VERIFIED_PATHS) {
        const extractedVal = getByPath(extractedProfile, fieldPath);
        const existingVal = getByPath(existingPlain, fieldPath);

        if (verifiedSet.has(fieldPath)) {
            if (hasMeaningfulValue(extractedVal) && !valuesEqual(existingVal, extractedVal)) {
                conflicts.push({
                    field: fieldPath,
                    verifiedValue: existingVal,
                    extractedValue: extractedVal,
                    detectedAt: new Date()
                });
            }
            // Preserve verified value
            continue;
        }

        setByPath(existing, fieldPath, extractedVal);
    }

    existing.missingFields = extractedProfile.missingFields || [];
    existing.confidence = extractedProfile.confidence;
    existing.conflicts = conflicts;
    existing.lastAnalyzedAt = new Date();

    const savedProfile = await existing.save();

    const finalSkills = savedProfile.skills || extractedProfile.skills;
    await syncUserSkills(userId, finalSkills, userModel);

    return {
        candidateProfile: savedProfile,
        conflicts,
        created: false
    };
}

async function syncUserSkills(userId, skills, userModel) {
    if (!userModel || !skills) {
        return;
    }

    const user = await userModel.findById(userId);
    if (!user) {
        return;
    }

    const combined = [
        ...(user.skills || []),
        ...(skills.technical || []),
        ...(skills.tools || [])
    ];

    const deduped = [];
    const seen = new Set();
    for (const skill of combined) {
        if (typeof skill !== 'string') continue;
        const normalized = skill.trim().replace(/\s+/g, ' ');
        const key = normalized.toLowerCase();
        if (normalized && !seen.has(key)) {
            seen.add(key);
            deduped.push(normalized);
        }
    }

    user.skills = deduped;
    await user.save();
}

async function updatePreferredLocation({
    userId,
    preferredLocation,
    candidateProfileModel = CandidateProfileModel
}) {
    if (!userId) {
        throw new Error('userId is required to update a candidate profile.');
    }

    const existing = await candidateProfileModel.findOne({ user: userId });
    if (!existing) {
        return null;
    }

    existing.preferredLocation = preferredLocation;
    return typeof existing.save === 'function'
        ? existing.save()
        : candidateProfileModel.findOneAndUpdate(
            { user: userId },
            { $set: { preferredLocation } },
            { returnDocument: 'after' }
        );
}

const EDITABLE_PROFILE_SECTIONS = [
    'personalInfo',
    'summary',
    'professionalDetails',
    'skills',
    'skillDetails',
    'experience',
    'education',
    'projects',
    'certifications',
    'certificationDetails',
    'achievements',
    'additionalInfo',
    'targetJobProfiles',
    'preferredLocation'
];

async function updateCandidateProfileSections({
    userId,
    updates,
    candidateProfileModel = CandidateProfileModel,
    userModel = UserModel
}) {
    if (!userId) {
        throw new Error('userId is required to update a candidate profile.');
    }

    const existing = await candidateProfileModel.findOne({ user: userId });
    if (!existing) {
        return null;
    }

    const setPayload = {};
    for (const key of EDITABLE_PROFILE_SECTIONS) {
        if (updates[key] !== undefined) {
            setPayload[key] = updates[key];
            existing[key] = updates[key];
        }
    }

    const saved = typeof existing.save === 'function'
        ? await existing.save()
        : await candidateProfileModel.findOneAndUpdate(
            { user: userId },
            { $set: setPayload },
            { returnDocument: 'after' }
        );

    if (updates.skills) {
        await syncUserSkills(userId, updates.skills, userModel);
    }

    return saved;
}

module.exports = {
    upsertCandidateProfile,
    updatePreferredLocation,
    updateCandidateProfileSections,
    TRACKED_VERIFIED_PATHS
};
