const ApplicationDraftModel = require('../models/applicationDraft.model');
const {
    prepareApplication,
    computeUserInputRequired,
    ApplicationPreparationError
} = require('../agents/applicationPreparation.agent');

async function upsertApplicationDraft(
    userId,
    jobId,
    draft,
    { applicationDraftModel = ApplicationDraftModel } = {}
) {
    const existing = await applicationDraftModel.findOne({ userId, jobId });
    if (!existing) {
        return applicationDraftModel.create({
            ...draft,
            userId,
            jobId
        });
    }

    Object.assign(existing, {
        matchId: draft.matchId,
        tailoredResumeId: draft.tailoredResumeId,
        targetRole: draft.targetRole,
        coverLetter: draft.coverLetter,
        questions: draft.questions,
        formFieldMapping: draft.formFieldMapping,
        userInputRequired: draft.userInputRequired,
        status: draft.status,
        metadata: draft.metadata
    });

    return existing.save();
}

async function getApplicationDraft(userId, jobId, { applicationDraftModel = ApplicationDraftModel } = {}) {
    return applicationDraftModel.findOne({ userId, jobId });
}

async function getApplicationDraftById(id, userId, { applicationDraftModel = ApplicationDraftModel } = {}) {
    return applicationDraftModel.findOne({ _id: id, userId });
}

async function deleteApplicationDraft(userId, jobId, { applicationDraftModel = ApplicationDraftModel } = {}) {
    const existing = await applicationDraftModel.findOne({ userId, jobId });
    if (!existing) {
        return null;
    }
    await applicationDraftModel.deleteOne({ _id: existing._id, userId });
    return existing;
}

async function updateUserAnswer(
    userId,
    jobId,
    questionId,
    answer,
    { applicationDraftModel = ApplicationDraftModel } = {}
) {
    const draft = await applicationDraftModel.findOne({ userId, jobId });
    if (!draft) {
        throw new ApplicationPreparationError('Application draft not found.', 404, 'DRAFT_NOT_FOUND');
    }

    const idx = (draft.questions || []).findIndex((q) => q.id === questionId);
    if (idx === -1) {
        throw new ApplicationPreparationError('Question not found in application draft.', 404, 'QUESTION_NOT_FOUND');
    }

    const updatedQuestions = [...draft.questions];
    updatedQuestions[idx] = {
        ...updatedQuestions[idx],
        status: 'answered',
        answer: String(answer).trim(),
        answerSource: 'user',
        requiresUserInput: false
    };

    draft.questions = updatedQuestions;
    draft.userInputRequired = computeUserInputRequired(updatedQuestions, draft.formFieldMapping);
    draft.status = draft.userInputRequired.length > 0 ? 'draft' : 'ready_for_review';

    return draft.save();
}

async function updateUserFieldValue(
    userId,
    jobId,
    field,
    value,
    { applicationDraftModel = ApplicationDraftModel } = {}
) {
    const draft = await applicationDraftModel.findOne({ userId, jobId });
    if (!draft) {
        throw new ApplicationPreparationError('Application draft not found.', 404, 'DRAFT_NOT_FOUND');
    }

    const idx = (draft.formFieldMapping || []).findIndex((f) => f.field === field);
    if (idx === -1) {
        throw new ApplicationPreparationError('Form field not found in application draft.', 404, 'FIELD_NOT_FOUND');
    }

    const updatedFields = [...draft.formFieldMapping];
    updatedFields[idx] = {
        ...updatedFields[idx],
        value: String(value).trim(),
        source: 'user',
        requiresUserInput: false
    };

    draft.formFieldMapping = updatedFields;
    draft.userInputRequired = computeUserInputRequired(draft.questions, updatedFields);
    draft.status = draft.userInputRequired.length > 0 ? 'draft' : 'ready_for_review';

    return draft.save();
}

async function generateAndSaveApplicationDraft(
    userId,
    jobId,
    { useMatch = true, useTailoredResume = true } = {},
    deps = {}
) {
    const draft = await prepareApplication(
        userId,
        jobId,
        { useMatch, useTailoredResume },
        deps
    );
    return upsertApplicationDraft(userId, jobId, draft, deps);
}

module.exports = {
    upsertApplicationDraft,
    getApplicationDraft,
    getApplicationDraftById,
    deleteApplicationDraft,
    updateUserAnswer,
    updateUserFieldValue,
    generateAndSaveApplicationDraft
};
