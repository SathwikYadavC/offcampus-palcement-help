function getFieldValue(applicationDraft, fieldName) {
    const entry = (applicationDraft?.formFieldMapping || []).find((f) => f.field === fieldName);
    return entry && typeof entry.value === 'string' && entry.value.trim() ? entry.value : null;
}

async function detect(page) {
    const formCount = await page.locator('form').count();
    return formCount > 0;
}

async function fillForm(page, applicationDraft, artifacts = {}) {
    const filled = [];
    const unfilled = [];
    const errors = [];

    const specs = [
        { field: 'fullName', selectors: ['input[name="fullName"]', 'input[name="name"]', 'input[placeholder*="full name" i]'] },
        { field: 'firstName', selectors: ['input[name*="first" i]', 'input[id*="first" i]', 'input[placeholder*="first name" i]'] },
        { field: 'lastName', selectors: ['input[name*="last" i]', 'input[id*="last" i]', 'input[placeholder*="last name" i]'] },
        { field: 'email', selectors: ['input[type="email"]', 'input[name*="email" i]', 'input[placeholder*="email" i]'] },
        { field: 'phone', selectors: ['input[type="tel"]', 'input[name*="phone" i]', 'input[placeholder*="phone" i]'] },
        { field: 'linkedIn', selectors: ['input[name*="linkedin" i]', 'input[placeholder*="linkedin" i]'] },
        { field: 'coverLetter', selectors: ['textarea[name*="cover" i]', 'textarea[placeholder*="cover" i]', 'textarea'] }
    ];

    for (const spec of specs) {
        const val = getFieldValue(applicationDraft, spec.field);
        if (!val) {
            unfilled.push(spec.field);
            continue;
        }
        let matched = false;
        for (const selector of spec.selectors) {
            try {
                const loc = page.locator(selector).first();
                if ((await loc.count()) > 0) {
                    await loc.fill(val);
                    matched = true;
                    break;
                }
            } catch (err) {
                errors.push(`${spec.field}: ${err.message}`);
            }
        }
        if (matched) filled.push(spec.field);
        else unfilled.push(spec.field);
    }

    if (Buffer.isBuffer(artifacts.tailoredResumePdf) && artifacts.tailoredResumePdf.length > 0) {
        const fileLoc = page.locator('input[type="file"]').first();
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
    } else {
        unfilled.push('resumeFile');
    }

    return { filled, unfilled, errors };
}

async function findSubmissionButton(page) {
    const selectors = ['button[type="submit"]', 'input[type="submit"]'];
    for (const selector of selectors) {
        const loc = page.locator(selector).first();
        if ((await loc.count()) > 0) {
            return loc;
        }
    }
    return null;
}

module.exports = {
    name: 'generic',
    supported: true,
    detect,
    fillForm,
    findSubmissionButton
};
