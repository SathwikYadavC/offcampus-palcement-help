/**
 * Pure ATS detector operating on URL + already-fetched HTML (no HTTP requests).
 */
function detectAts(url, pageHtml = '') {
    let host = '';
    try {
        host = new URL(url).hostname.toLowerCase();
    } catch {
        host = String(url || '').toLowerCase();
    }

    const html = String(pageHtml || '').toLowerCase();
    const signals = [];

    if (
        host === 'boards.greenhouse.io' ||
        host === 'job-boards.greenhouse.io' ||
        host === 'greenhouse.io' ||
        host.endsWith('.greenhouse.io') ||
        html.includes('grnhse_app') ||
        html.includes('greenhouse.io/embed')
    ) {
        signals.push(`host/html matched greenhouse (${host || 'html'})`);
        return { ats: 'greenhouse', confidence: 0.95, signals };
    }

    if (
        host === 'jobs.lever.co' ||
        host === 'lever.co' ||
        host.endsWith('.lever.co') ||
        html.includes('lever-application-form')
    ) {
        signals.push(`host/html matched lever (${host || 'html'})`);
        return { ats: 'lever', confidence: 0.95, signals };
    }

    if (
        host === 'workday.com' ||
        host.endsWith('.workday.com') ||
        host.endsWith('.myworkdayjobs.com') ||
        html.includes('workday')
    ) {
        signals.push(`host/html matched workday (${host || 'html'})`);
        return { ats: 'workday', confidence: 0.9, signals };
    }

    if (
        host === 'jobs.ashbyhq.com' ||
        host === 'ashbyhq.com' ||
        host.endsWith('.ashbyhq.com')
    ) {
        signals.push(`host matched ashby (${host})`);
        return { ats: 'ashby', confidence: 0.95, signals };
    }

    if (
        host === 'smartrecruiters.com' ||
        host.endsWith('.smartrecruiters.com')
    ) {
        signals.push(`host matched smartrecruiters (${host})`);
        return { ats: 'smartrecruiters', confidence: 0.95, signals };
    }

    if (
        html.includes('<form') &&
        (html.includes('type="email"') || html.includes('type="file"') || html.includes('<input') || html.includes('<textarea'))
    ) {
        signals.push('generic HTML form elements detected');
        return { ats: 'generic', confidence: 0.6, signals };
    }

    return { ats: 'unknown', confidence: 0.1, signals: [] };
}

module.exports = { detectAts };
