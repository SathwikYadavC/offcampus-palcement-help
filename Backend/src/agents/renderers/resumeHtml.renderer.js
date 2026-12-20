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
 * Pure deterministic converter: TailoredResume JSON -> self-contained ATS-friendly HTML.
 * All interpolated values are escaped via escapeHtml().
 */
function buildResumeHtml(tailoredResume, { fontSizePt = 10.5, lineHeight = 1.35 } = {}) {
    const c = tailoredResume?.contact || {};
    const skills = tailoredResume?.skills || {};
    const experience = Array.isArray(tailoredResume?.experience) ? tailoredResume.experience : [];
    const projects = Array.isArray(tailoredResume?.projects) ? tailoredResume.projects : [];
    const education = Array.isArray(tailoredResume?.education) ? tailoredResume.education : [];
    const certifications = Array.isArray(tailoredResume?.certifications) ? tailoredResume.certifications : [];
    const achievements = Array.isArray(tailoredResume?.achievements) ? tailoredResume.achievements : [];

    const contactParts = [
        c.email,
        c.phone,
        c.location,
        ...(Array.isArray(c.links) ? c.links : [])
    ].filter((part) => typeof part === 'string' && part.trim().length > 0);

    const skillGroups = [
        { label: 'Technical', items: skills.technical },
        { label: 'Tools', items: skills.tools },
        { label: 'Languages', items: skills.languages },
        { label: 'Soft', items: skills.soft }
    ].filter((group) => Array.isArray(group.items) && group.items.length > 0);

    const summaryHtml = tailoredResume?.summary
        ? `<section><h2>Summary</h2><p>${escapeHtml(tailoredResume.summary)}</p></section>`
        : '';

    const skillsHtml = skillGroups.length
        ? `<section><h2>Skills</h2>${skillGroups
            .map((g) => `<div class="skills-row"><strong>${escapeHtml(g.label)}:</strong> ${g.items.map(escapeHtml).join(', ')}</div>`)
            .join('')}</section>`
        : '';

    const experienceHtml = experience.length
        ? `<section><h2>Experience</h2>${experience.map((exp) => {
            const dates = [exp.startDate, exp.endDate || 'Present'].filter(Boolean).map(escapeHtml).join(' – ');
            const descItems = Array.isArray(exp.description)
                ? exp.description.filter(Boolean)
                : (exp.description ? [exp.description] : []);
            const descHtml = descItems.length ? `<p>${descItems.map(escapeHtml).join(' ')}</p>` : '';
            const highlights = Array.isArray(exp.highlights) ? exp.highlights.filter(Boolean) : [];
            return `<article class="entry">
  <div class="role-header"><span>${escapeHtml(exp.role)}</span>${dates ? `<span class="role-dates">${dates}</span>` : ''}</div>
  <div>${escapeHtml(exp.company)}</div>
  ${descHtml}
  ${renderListItems(highlights)}
</article>`;
        }).join('')}</section>`
        : '';

    const projectsHtml = projects.length
        ? `<section><h2>Projects</h2>${projects.map((proj) => {
            const techHtml = Array.isArray(proj.technologies) && proj.technologies.length
                ? `<div><strong>Technologies:</strong> ${proj.technologies.map(escapeHtml).join(', ')}</div>`
                : '';
            const urlHtml = proj.url ? `<div class="muted">${escapeHtml(proj.url)}</div>` : '';
            const descHtml = proj.description ? `<p>${escapeHtml(proj.description)}</p>` : '';
            return `<article class="entry">
  <div><strong>${escapeHtml(proj.name)}</strong></div>
  ${descHtml}${techHtml}${urlHtml}
</article>`;
        }).join('')}</section>`
        : '';

    const educationHtml = education.length
        ? `<section><h2>Education</h2>${education.map((edu) => {
            const field = edu.fieldOfStudy ? `, ${escapeHtml(edu.fieldOfStudy)}` : '';
            const years = [edu.startYear, edu.graduationYear].filter((y) => y !== null && y !== undefined).map(escapeHtml).join(' – ');
            const grade = edu.grade ? ` · ${escapeHtml(edu.grade)}` : '';
            return `<article class="entry">
  <div><strong>${escapeHtml(edu.degree)}${field}</strong> — ${escapeHtml(edu.institution)}</div>
  ${years || grade ? `<div class="role-dates">${years}${grade}</div>` : ''}
</article>`;
        }).join('')}</section>`
        : '';

    const certsHtml = certifications.length
        ? `<section><h2>Certifications</h2>${renderListItems(certifications)}</section>`
        : '';

    const achievementsHtml = achievements.length
        ? `<section><h2>Achievements</h2>${renderListItems(achievements)}</section>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(c.fullName || 'Resume')}</title>
  <style>
    @page { size: A4; margin: 12mm 14mm; }
    html, body {
      font-family: 'Calibri', 'Helvetica', 'Arial', sans-serif;
      font-size: ${fontSizePt}pt;
      line-height: ${lineHeight};
      color: #111;
      background: #fff;
      margin: 0;
    }
    h1 { font-size: 18pt; margin: 0 0 4px 0; }
    h2 { font-size: 11pt; margin: 10px 0 4px 0; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #ccc; padding-bottom: 2px; }
    p { margin: 0 0 4px 0; }
    ul { margin: 2px 0 6px 0; padding-left: 16px; }
    li { margin: 0 0 2px 0; }
    .entry { margin-bottom: 6px; }
    .role-header { display: flex; justify-content: space-between; font-weight: 600; }
    .role-dates { color: #555; font-weight: normal; font-size: 9.5pt; }
    .contact { font-size: 9.5pt; color: #333; margin: 0 0 8px 0; }
    .skills-row { margin: 0 0 3px 0; font-size: 10pt; }
    .skills-row strong { color: #000; }
    .muted { color: #555; font-size: 9.5pt; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(c.fullName || 'Candidate')}</h1>
    ${contactParts.length ? `<div class="contact">${contactParts.map(escapeHtml).join(' · ')}</div>` : ''}
  </header>
  ${summaryHtml}
  ${skillsHtml}
  ${experienceHtml}
  ${projectsHtml}
  ${educationHtml}
  ${certsHtml}
  ${achievementsHtml}
</body>
</html>`;
}

module.exports = {
    escapeHtml,
    buildResumeHtml
};
