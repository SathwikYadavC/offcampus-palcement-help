/**
 * Escapes HTML special characters to prevent injection when interpolating
 * untrusted candidate or LLM-derived strings into HTML.
 */
function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderListItems(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return '';
    }
    return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

/**
 * Pure deterministic converter: TailoredResume JSON -> self-contained HTML.
 * All interpolated values are escaped via escapeHtml().
 */
function buildResumeHtml(tailoredResume) {
    const c = tailoredResume?.contact || {};
    const targetRole = tailoredResume?.targetRole || {};
    const skills = tailoredResume?.skills || {};
    const experience = Array.isArray(tailoredResume?.experience) ? tailoredResume.experience : [];
    const projects = Array.isArray(tailoredResume?.projects) ? tailoredResume.projects : [];
    const education = Array.isArray(tailoredResume?.education) ? tailoredResume.education : [];
    const certifications = Array.isArray(tailoredResume?.certifications) ? tailoredResume.certifications : [];

    const contactParts = [
        c.email,
        c.phone,
        c.location,
        ...(Array.isArray(c.links) ? c.links : [])
    ].filter((part) => typeof part === 'string' && part.trim().length > 0);

    const skillGroups = [
        { label: 'Technical', items: skills.technical },
        { label: 'Tools', items: skills.tools },
        { label: 'Soft Skills', items: skills.soft },
        { label: 'Languages', items: skills.languages }
    ].filter((group) => Array.isArray(group.items) && group.items.length > 0);

    const summaryHtml = tailoredResume?.summary
        ? `<section><h2>Summary</h2><p>${escapeHtml(tailoredResume.summary)}</p></section>`
        : '';

    const skillsHtml = skillGroups.length
        ? `<section><h2>Skills</h2>${skillGroups
            .map((g) => `<p><strong>${escapeHtml(g.label)}:</strong> ${g.items.map(escapeHtml).join(', ')}</p>`)
            .join('')}</section>`
        : '';

    const experienceHtml = experience.length
        ? `<section><h2>Experience</h2>${experience.map((exp) => {
            const dates = [exp.startDate, exp.endDate || 'Present'].filter(Boolean).map(escapeHtml).join(' – ');
            const bullets = [...(exp.highlights || []), ...(exp.description || [])].filter(Boolean);
            return `<article class="entry">
  <div class="entry-header">
    <strong>${escapeHtml(exp.role)}</strong> — ${escapeHtml(exp.company)}
    ${dates ? `<span class="dates">${dates}</span>` : ''}
  </div>
  ${renderListItems(bullets)}
</article>`;
        }).join('')}</section>`
        : '';

    const projectsHtml = projects.length
        ? `<section><h2>Projects</h2>${projects.map((proj) => {
            const tech = Array.isArray(proj.technologies) && proj.technologies.length
                ? ` <span class="muted">(${proj.technologies.map(escapeHtml).join(', ')})</span>`
                : '';
            const urlHtml = proj.url ? `<p class="muted">${escapeHtml(proj.url)}</p>` : '';
            const descHtml = proj.description ? `<p>${escapeHtml(proj.description)}</p>` : '';
            return `<article class="entry">
  <div class="entry-header"><strong>${escapeHtml(proj.name)}</strong>${tech}</div>
  ${descHtml}${urlHtml}
</article>`;
        }).join('')}</section>`
        : '';

    const educationHtml = education.length
        ? `<section><h2>Education</h2><ul>${education.map((edu) => {
            const field = edu.fieldOfStudy ? ` in ${escapeHtml(edu.fieldOfStudy)}` : '';
            const years = [edu.startYear, edu.graduationYear].filter((y) => y !== null && y !== undefined).map(escapeHtml).join('–');
            const grade = edu.grade ? ` · ${escapeHtml(edu.grade)}` : '';
            return `<li><strong>${escapeHtml(edu.degree)}${field}</strong>, ${escapeHtml(edu.institution)}${years ? ` (${years})` : ''}${grade}</li>`;
        }).join('')}</ul></section>`
        : '';

    const certsHtml = certifications.length
        ? `<section><h2>Certifications</h2>${renderListItems(certifications)}</section>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(c.fullName || 'Resume')}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #1a1a1a; font-size: 11pt; line-height: 1.45; margin: 0; }
    header { border-bottom: 1.5px solid #222; padding-bottom: 8px; margin-bottom: 12px; }
    h1 { font-size: 18pt; margin: 0 0 4px 0; }
    .target-role { font-size: 10pt; color: #444; margin: 0 0 4px 0; }
    .contact { font-size: 9.5pt; color: #333; margin: 0; }
    section { margin-bottom: 12px; }
    h2 { font-size: 11.5pt; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #ddd; padding-bottom: 2px; margin: 0 0 6px 0; }
    .entry { margin-bottom: 8px; }
    .entry-header { display: flex; justify-content: space-between; align-items: baseline; }
    .dates, .muted { color: #555; font-size: 9.5pt; }
    ul { margin: 4px 0 0 18px; padding: 0; }
    li { margin-bottom: 2px; }
    p { margin: 3px 0; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(c.fullName || 'Candidate')}</h1>
    ${targetRole.title ? `<p class="target-role">${escapeHtml(targetRole.title)}${targetRole.company ? ` — ${escapeHtml(targetRole.company)}` : ''}</p>` : ''}
    ${contactParts.length ? `<p class="contact">${contactParts.map(escapeHtml).join(' | ')}</p>` : ''}
  </header>
  ${summaryHtml}
  ${skillsHtml}
  ${experienceHtml}
  ${projectsHtml}
  ${educationHtml}
  ${certsHtml}
</body>
</html>`;
}

module.exports = {
    escapeHtml,
    buildResumeHtml
};
