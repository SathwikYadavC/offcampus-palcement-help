function getFieldValue(applicationDraft, fieldName) {
    const entry = (applicationDraft?.formFieldMapping || []).find((f) => f.field === fieldName);
    return entry && typeof entry.value === 'string' && entry.value.trim() ? entry.value : null;
}

async function tryFill(page, selectors, value) {
    if (!value) return false;
    for (const selector of selectors) {
        const locator = page.locator(selector).first();
        if ((await locator.count()) > 0) {
            await locator.fill(value);
            return true;
        }
    }
    return false;
}

async function detect(page) {
    const url = page.url().toLowerCase();
    if (url.includes('lever.co')) return true;
    const html = (await page.content()).toLowerCase();
    return html.includes('lever-application-form');
}

async function fillForm(page, applicationDraft, artifacts = {}) {
    const filled = [];
    const unfilled = [];
    const errors = [];

    const fieldSpecs = [
        { field: 'fullName', selectors: ['input[name="name"]', 'input[placeholder*="Full name" i]'] },
        { field: 'email', selectors: ['input[name="email"]', 'input[type="email"]'] },
        { field: 'phone', selectors: ['input[name="phone"]', 'input[type="tel"]'] },
        { field: 'linkedIn', selectors: ['input[name="urls[LinkedIn]"]', 'input[name*="linkedin" i]'] },
        { field: 'github', selectors: ['input[name="urls[GitHub]"]', 'input[name*="github" i]'] },
        { field: 'coverLetter', selectors: ['textarea[name="comments"]', 'textarea[name*="cover" i]'] }
    ];

    for (const spec of fieldSpecs) {
        const val = getFieldValue(applicationDraft, spec.field);
        if (!val) {
            unfilled.push(spec.field);
            continue;
        }
        try {
            const ok = await tryFill(page, spec.selectors, val);
            if (ok) filled.push(spec.field);
            else unfilled.push(spec.field);
        } catch (err) {
            errors.push(`${spec.field}: ${err.message}`);
            unfilled.push(spec.field);
        }
    }

    if (Buffer.isBuffer(artifacts.tailoredResumePdf) && artifacts.tailoredResumePdf.length > 0) {
        try {
            const fileLoc = page.locator('input[type="file"][name="resume"], input[type="file"]').first();
            if ((await fileLoc.count()) > 0) {
                await fileLoc.setInputFiles({
                    name: 'resume.pdf',
                    mimeType: 'application/pdf',
                    buffer: artifacts.tailoredResumePdf
                });
                filled.push('resumeFile');
            } else {
                unfilled.push('resumeFile');
            }
        } catch (err) {
            errors.push(`resumeFile: ${err.message}`);
            unfilled.push('resumeFile');
        }
    } else {
        unfilled.push('resumeFile');
    }

    return { filled, unfilled, errors };
}

async function findSubmissionButton(page) {
    const selectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Submit application")'
    ];
    for (const selector of selectors) {
        const locator = page.locator(selector).first();
        if ((await locator.count()) > 0) {
            return locator;
        }
    }
    return null;
}

module.exports = {
    name: 'lever',
    supported: true,
    detect,
    fillForm,
    findSubmissionButton
};
