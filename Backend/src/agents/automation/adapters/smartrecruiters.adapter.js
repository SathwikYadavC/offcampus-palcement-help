async function detect() {
    return false;
}

async function fillForm() {
    return {
        filled: [],
        unfilled: ['all'],
        errors: [],
        manualActionRequired: true,
        reason: 'ATS not yet supported — please apply manually.'
    };
}

async function findSubmissionButton() {
    return null;
}

module.exports = {
    name: 'smartrecruiters',
    supported: false,
    detect,
    fillForm,
    findSubmissionButton
};
