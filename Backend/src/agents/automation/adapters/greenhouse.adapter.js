function getFieldValue(applicationDraft, fieldName) {
    const entry = (applicationDraft?.formFieldMapping || []).find((f) => f.field === fieldName);
    return entry && typeof entry.value === 'string' && entry.value.trim() ? entry.value : null;
}

async function tryFill(page, selectors, value) {
    if (!value) return false;
    for (const selector of selectors) {
        const locator = page.locator(selector).first();
        if ((await locator.count()) > 0 && (await locator.isVisible().catch(() => true))) {
            await locator.fill(value);
            return true;
        }
    }
    return false;
}

async function tryUploadPdf(page, selectors, pdfBuffer) {
    if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) return false;
    for (const selector of selectors) {
        const locator = page.locator(selector).first();
        if ((await locator.count()) > 0) {
            await locator.setInputFiles({
                name: 'resume.pdf',
                mimeType: 'application/pdf',
                buffer: pdfBuffer
            });
            return true;
        }
    }
    return false;
}

async function detect(page) {
    const url = page.url().toLowerCase();
    if (url.includes('greenhouse.io')) return true;
    const html = (await page.content()).toLowerCase();
    return html.includes('grnhse_app') || html.includes('greenhouse');
}

async function fillForm(page, applicationDraft, artifacts = {}) {
    const filled = [];
    const unfilled = [];
    const errors = [];

    const fieldSpecs = [
        { field: 'firstName', selectors: ['#first_name', 'input[name="first_name"]', 'input[name*="first" i]'] },
        { field: 'lastName', selectors: ['#last_name', 'input[name="last_name"]', 'input[name*="last" i]'] },
        { field: 'email', selectors: ['#email', 'input[name="email"]', 'input[type="email"]'] },
        { field: 'phone', selectors: ['#phone', 'input[name="phone"]', 'input[type="tel"]'] },
        { field: 'linkedIn', selectors: ['input[name*="linkedin" i]', 'input[id*="linkedin" i]', 'input[placeholder*="linkedin" i]'] },
        { field: 'github', selectors: ['input[name*="github" i]', 'input[id*="github" i]'] },
        { field: 'coverLetter', selectors: ['textarea[name*="cover" i]', '#cover_letter', 'textarea[id*="cover" i]'] }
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

    try {
        const uploaded = await tryUploadPdf(
            page,
            ['input[type="file"][name*="resume" i]', 'input[type="file"]'],
            artifacts.tailoredResumePdf
        );
        if (uploaded) filled.push('resumeFile');
        else unfilled.push('resumeFile');
    } catch (err) {
        errors.push(`resumeFile: ${err.message}`);
        unfilled.push('resumeFile');
    }

    return { filled, unfilled, errors };
}

async function findSubmissionButton(page) {
    const selectors = [
        '#submit_app',
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Submit Application")',
        'button:has-text("Submit")'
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
    name: 'greenhouse',
    supported: true,
    detect,
    fillForm,
    findSubmissionButton
};
