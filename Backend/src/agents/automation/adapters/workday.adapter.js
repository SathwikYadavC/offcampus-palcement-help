async function detect(page) {
    const url = page.url().toLowerCase();
    return url.includes('workday.com') || url.includes('myworkdayjobs.com');
}

async function fillForm(page) {
    const html = (await page.content()).toLowerCase();
    const requiresAccount =
        html.includes('create account') ||
        html.includes('sign in') ||
        html.includes('type="password"');

    return {
        filled: [],
        unfilled: ['all'],
        errors: [],
        manualActionRequired: true,
        reason: requiresAccount
            ? 'Workday requires account creation or sign-in — please complete manually.'
            : 'Workday multi-step workflow requires manual completion.'
    };
}

async function findSubmissionButton() {
    return null;
}

module.exports = {
    name: 'workday',
    supported: false,
    detect,
    fillForm,
    findSubmissionButton
};
