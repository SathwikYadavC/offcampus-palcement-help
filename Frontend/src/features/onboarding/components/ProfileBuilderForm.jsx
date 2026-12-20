import React, { useEffect, useState } from 'react';

const SECTIONS = [
    { id: 'personal', label: '1. Personal Info' },
    { id: 'summary', label: '2. Summary' },
    { id: 'education', label: '3. Education' },
    { id: 'experience', label: '4. Work Experience' },
    { id: 'projects', label: '5. Projects' },
    { id: 'skills', label: '6. Skills' },
    { id: 'certifications', label: '7. Certifications' },
    { id: 'achievements', label: '8. Achievements & More' },
    { id: 'jobProfile', label: '9. My Job Profile' },
    { id: 'review', label: '10. Review & Save' }
];

const SKILL_CATEGORIES = [
    { key: 'technical', label: 'Technical skills' },
    { key: 'languages', label: 'Programming languages' },
    { key: 'frameworks', label: 'Frameworks' },
    { key: 'libraries', label: 'Libraries' },
    { key: 'databases', label: 'Databases' },
    { key: 'cloudPlatforms', label: 'Cloud platforms' },
    { key: 'devopsTools', label: 'DevOps tools' },
    { key: 'testingTools', label: 'Testing tools' },
    { key: 'software', label: 'Software & applications' },
    { key: 'soft', label: 'Soft skills' },
    { key: 'domainSpecific', label: 'Domain-specific skills' }
];

function toList(val) {
    if (Array.isArray(val)) return val.map((v) => String(v || '').trim()).filter(Boolean);
    if (typeof val === 'string') {
        return val.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    }
    return [];
}

function toCommaString(arr) {
    return Array.isArray(arr) ? arr.join(', ') : '';
}

function toLineString(arr) {
    return Array.isArray(arr) ? arr.join('\n') : '';
}

function createInitialState(profile = {}) {
    const p = profile?.personalInfo || {};
    const pd = profile?.professionalDetails || {};
    const s = profile?.skills || {};
    const add = profile?.additionalInfo || {};

    return {
        personalInfo: {
            fullName: p.fullName || '',
            email: p.email || '',
            phone: p.phone || '',
            location: p.location || '',
            city: p.city || '',
            state: p.state || '',
            country: p.country || '',
            linkedin: p.linkedin || '',
            github: p.github || '',
            portfolio: p.portfolio || '',
            website: p.website || '',
            additionalLinks: Array.isArray(p.additionalLinks) ? p.additionalLinks : []
        },
        summary: profile?.summary || '',
        professionalDetails: {
            yearsOfExperience: pd.yearsOfExperience ?? '',
            currentJobTitle: pd.currentJobTitle || '',
            previousJobTitles: Array.isArray(pd.previousJobTitles) ? pd.previousJobTitles : [],
            background: pd.background || '',
            areasOfExpertise: Array.isArray(pd.areasOfExpertise) ? pd.areasOfExpertise : [],
            careerAchievements: Array.isArray(pd.careerAchievements) ? pd.careerAchievements : [],
            industryExperience: Array.isArray(pd.industryExperience) ? pd.industryExperience : []
        },
        education: Array.isArray(profile?.education) ? profile.education.map((e) => ({
            institution: e.institution || '',
            degree: e.degree || '',
            fieldOfStudy: e.fieldOfStudy || '',
            startYear: e.startYear ?? '',
            graduationYear: e.graduationYear ?? '',
            currentlyStudying: Boolean(e.currentlyStudying),
            grade: e.grade || '',
            coursework: Array.isArray(e.coursework) ? e.coursework : [],
            description: e.description || ''
        })) : [],
        experience: Array.isArray(profile?.experience) ? profile.experience.map((e) => ({
            company: e.company || '',
            role: e.role || '',
            employmentType: e.employmentType || '',
            location: e.location || '',
            startDate: e.startDate || '',
            endDate: e.endDate || '',
            currentlyWorking: Boolean(e.currentlyWorking),
            detailedDescription: e.detailedDescription || (Array.isArray(e.description) ? e.description.join('\n') : ''),
            responsibilities: Array.isArray(e.responsibilities) ? e.responsibilities : [],
            achievements: Array.isArray(e.achievements) ? e.achievements : [],
            technologies: Array.isArray(e.technologies) ? e.technologies : [],
            tools: Array.isArray(e.tools) ? e.tools : [],
            skillsDemonstrated: Array.isArray(e.skillsDemonstrated) ? e.skillsDemonstrated : [],
            quantifiableResults: Array.isArray(e.quantifiableResults) ? e.quantifiableResults : [],
            additionalContext: e.additionalContext || ''
        })) : [],
        projects: Array.isArray(profile?.projects) ? profile.projects.map((pr) => ({
            name: pr.name || '',
            projectType: pr.projectType || '',
            overview: pr.overview || '',
            description: pr.description || '',
            problemSolved: pr.problemSolved || '',
            personalImplementation: pr.personalImplementation || '',
            responsibilities: Array.isArray(pr.responsibilities) ? pr.responsibilities : [],
            architecture: pr.architecture || '',
            technologies: Array.isArray(pr.technologies) ? pr.technologies : [],
            tools: Array.isArray(pr.tools) ? pr.tools : [],
            keyFeatures: Array.isArray(pr.keyFeatures) ? pr.keyFeatures : [],
            challenges: pr.challenges || '',
            solutions: pr.solutions || '',
            results: pr.results || '',
            url: pr.url || '',
            liveUrl: pr.liveUrl || '',
            startDate: pr.startDate || '',
            completionDate: pr.completionDate || '',
            isTeamProject: Boolean(pr.isTeamProject),
            teamSize: pr.teamSize ?? ''
        })) : [],
        skills: {
            technical: Array.isArray(s.technical) ? s.technical : [],
            languages: Array.isArray(s.languages) ? s.languages : [],
            frameworks: Array.isArray(s.frameworks) ? s.frameworks : [],
            libraries: Array.isArray(s.libraries) ? s.libraries : [],
            databases: Array.isArray(s.databases) ? s.databases : [],
            cloudPlatforms: Array.isArray(s.cloudPlatforms) ? s.cloudPlatforms : [],
            devopsTools: Array.isArray(s.devopsTools) ? s.devopsTools : [],
            testingTools: Array.isArray(s.testingTools) ? s.testingTools : [],
            software: Array.isArray(s.software) ? s.software : [],
            soft: Array.isArray(s.soft) ? s.soft : [],
            domainSpecific: Array.isArray(s.domainSpecific) ? s.domainSpecific : []
        },
        skillDetails: Array.isArray(profile?.skillDetails) ? profile.skillDetails : [],
        certificationDetails: Array.isArray(profile?.certificationDetails) && profile.certificationDetails.length > 0
            ? profile.certificationDetails
            : (Array.isArray(profile?.certifications)
                ? profile.certifications.map((c) => ({
                    name: typeof c === 'string' ? c : (c?.name || ''),
                    issuer: '',
                    issueDate: '',
                    expirationDate: '',
                    credentialId: '',
                    credentialUrl: '',
                    description: ''
                }))
                : []),
        achievements: Array.isArray(profile?.achievements) ? profile.achievements : [],
        additionalInfo: {
            awards: Array.isArray(add.awards) ? add.awards : [],
            publications: Array.isArray(add.publications) ? add.publications : [],
            research: Array.isArray(add.research) ? add.research : [],
            openSource: Array.isArray(add.openSource) ? add.openSource : [],
            volunteer: Array.isArray(add.volunteer) ? add.volunteer : [],
            languagesKnown: Array.isArray(add.languagesKnown) ? add.languagesKnown : [],
            memberships: Array.isArray(add.memberships) ? add.memberships : [],
            other: add.other || ''
        },
        targetJobProfiles: Array.isArray(profile?.targetJobProfiles) ? profile.targetJobProfiles : []
    };
}

function ProfileBuilderForm({
    initialProfile,
    onSave,
    saving = false,
    submitLabel = 'Save Profile',
    storageKey = null,
    secondaryAction = null
}) {
    const [activeSection, setActiveSection] = useState('personal');
    const [form, setForm] = useState(() => {
        if (storageKey && typeof window !== 'undefined') {
            try {
                const cached = window.localStorage.getItem(storageKey);
                if (cached) return createInitialState(JSON.parse(cached));
            } catch {
                // Ignore invalid draft storage
            }
        }
        return createInitialState(initialProfile);
    });
    const [validationError, setValidationError] = useState('');

    useEffect(() => {
        if (storageKey && typeof window !== 'undefined') {
            try {
                window.localStorage.setItem(storageKey, JSON.stringify(form));
            } catch {
                // Ignore storage quota errors
            }
        }
    }, [form, storageKey]);

    const updatePersonal = (field, value) => {
        setForm((prev) => ({
            ...prev,
            personalInfo: { ...prev.personalInfo, [field]: value }
        }));
    };

    const updateProfDetail = (field, value) => {
        setForm((prev) => ({
            ...prev,
            professionalDetails: { ...prev.professionalDetails, [field]: value }
        }));
    };

    const addItem = (key, template) => {
        setForm((prev) => ({ ...prev, [key]: [...prev[key], template] }));
    };

    const updateItem = (key, idx, field, value) => {
        setForm((prev) => ({
            ...prev,
            [key]: prev[key].map((item, i) => (i === idx ? { ...item, [field]: value } : item))
        }));
    };

    const removeItem = (key, idx) => {
        setForm((prev) => ({
            ...prev,
            [key]: prev[key].filter((_, i) => i !== idx)
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setValidationError('');

        if (!form.personalInfo.fullName.trim()) {
            setValidationError('Full name is required in Personal Info.');
            setActiveSection('personal');
            return;
        }

        const payload = {
            personalInfo: {
                ...form.personalInfo,
                fullName: form.personalInfo.fullName.trim() || null,
                email: form.personalInfo.email.trim() || null,
                phone: form.personalInfo.phone.trim() || null,
                location: form.personalInfo.location.trim() || form.personalInfo.city.trim() || null
            },
            summary: form.summary.trim() || null,
            professionalDetails: {
                ...form.professionalDetails,
                yearsOfExperience: form.professionalDetails.yearsOfExperience === ''
                    ? null
                    : Number(form.professionalDetails.yearsOfExperience)
            },
            education: form.education.filter((ed) => ed.institution.trim() && ed.degree.trim()),
            experience: form.experience
                .filter((ex) => ex.company.trim() && ex.role.trim())
                .map((ex) => ({
                    ...ex,
                    description: ex.detailedDescription
                        ? ex.detailedDescription.split('\n').map((s) => s.trim()).filter(Boolean)
                        : []
                })),
            projects: form.projects
                .filter((pr) => pr.name.trim())
                .map((pr) => ({
                    ...pr,
                    teamSize: pr.teamSize === '' ? null : Number(pr.teamSize)
                })),
            skills: form.skills,
            skillDetails: form.skillDetails.filter((sk) => sk.name?.trim()),
            certificationDetails: form.certificationDetails.filter((c) => c.name.trim()),
            certifications: form.certificationDetails.map((c) => c.name.trim()).filter(Boolean),
            achievements: form.achievements.filter((a) => a.title.trim()),
            additionalInfo: form.additionalInfo,
            targetJobProfiles: form.targetJobProfiles
                .filter((tp) => tp.targetTitle.trim())
                .map((tp) => ({
                    ...tp,
                    minSalary: tp.minSalary === '' || tp.minSalary === null ? null : Number(tp.minSalary),
                    maxSalary: tp.maxSalary === '' || tp.maxSalary === null ? null : Number(tp.maxSalary)
                }))
        };

        await onSave(payload);
        if (storageKey && typeof window !== 'undefined') {
            window.localStorage.removeItem(storageKey);
        }
    };

    const currentIndex = SECTIONS.findIndex((s) => s.id === activeSection);

    return (
        <form onSubmit={handleSubmit} className="stack-form">
            <nav className="chip-list" aria-label="Profile sections" style={{ marginBottom: '1rem' }}>
                {SECTIONS.map((sec) => (
                    <button
                        key={sec.id}
                        type="button"
                        className={`chip${activeSection === sec.id ? ' badge-green' : ''}`}
                        onClick={() => setActiveSection(sec.id)}
                        style={{ cursor: 'pointer' }}
                    >
                        {sec.label}
                    </button>
                ))}
            </nav>

            {validationError && <p className="error-text" role="alert">{validationError}</p>}

            {activeSection === 'personal' && (
                <section className="surface-card stack-form" aria-label="Personal Information">
                    <h2>Personal Information</h2>
                    <div className="grid-auto">
                        <div className="form-field">
                            <label htmlFor="pf-fullName">Full name *</label>
                            <input id="pf-fullName" className="form-input" value={form.personalInfo.fullName} onChange={(e) => updatePersonal('fullName', e.target.value)} placeholder="Your full name" />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-email">Email</label>
                            <input id="pf-email" type="email" className="form-input" value={form.personalInfo.email} onChange={(e) => updatePersonal('email', e.target.value)} placeholder="you@example.com" />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-phone">Phone number</label>
                            <input id="pf-phone" className="form-input" value={form.personalInfo.phone} onChange={(e) => updatePersonal('phone', e.target.value)} placeholder="+91 ..." />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-city">Current city</label>
                            <input id="pf-city" className="form-input" value={form.personalInfo.city} onChange={(e) => updatePersonal('city', e.target.value)} placeholder="Bengaluru" />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-state">State</label>
                            <input id="pf-state" className="form-input" value={form.personalInfo.state} onChange={(e) => updatePersonal('state', e.target.value)} placeholder="Karnataka" />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-country">Country</label>
                            <input id="pf-country" className="form-input" value={form.personalInfo.country} onChange={(e) => updatePersonal('country', e.target.value)} placeholder="India" />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-linkedin">LinkedIn URL</label>
                            <input id="pf-linkedin" className="form-input" value={form.personalInfo.linkedin} onChange={(e) => updatePersonal('linkedin', e.target.value)} placeholder="https://linkedin.com/in/..." />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-github">GitHub URL</label>
                            <input id="pf-github" className="form-input" value={form.personalInfo.github} onChange={(e) => updatePersonal('github', e.target.value)} placeholder="https://github.com/..." />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-portfolio">Portfolio URL</label>
                            <input id="pf-portfolio" className="form-input" value={form.personalInfo.portfolio} onChange={(e) => updatePersonal('portfolio', e.target.value)} placeholder="https://..." />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-website">Personal website</label>
                            <input id="pf-website" className="form-input" value={form.personalInfo.website} onChange={(e) => updatePersonal('website', e.target.value)} placeholder="https://..." />
                        </div>
                    </div>
                    <div className="form-field">
                        <label htmlFor="pf-extraLinks">Additional professional links (comma or newline separated)</label>
                        <textarea
                            id="pf-extraLinks"
                            className="form-input"
                            rows={2}
                            value={toLineString(form.personalInfo.additionalLinks)}
                            onChange={(e) => updatePersonal('additionalLinks', toList(e.target.value))}
                            placeholder="https://leetcode.com/..."
                        />
                    </div>
                </section>
            )}

            {activeSection === 'summary' && (
                <section className="surface-card stack-form" aria-label="Professional Summary">
                    <h2>Professional Summary</h2>
                    <div className="form-field">
                        <label htmlFor="pf-summary">Professional summary</label>
                        <textarea id="pf-summary" className="form-input" rows={4} value={form.summary} onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))} placeholder="Write or refine your professional summary..." />
                    </div>
                    <div className="grid-auto">
                        <div className="form-field">
                            <label htmlFor="pf-yoe">Years of experience</label>
                            <input id="pf-yoe" type="number" min="0" step="0.5" className="form-input" value={form.professionalDetails.yearsOfExperience} onChange={(e) => updateProfDetail('yearsOfExperience', e.target.value)} />
                        </div>
                        <div className="form-field">
                            <label htmlFor="pf-curTitle">Current job title</label>
                            <input id="pf-curTitle" className="form-input" value={form.professionalDetails.currentJobTitle} onChange={(e) => updateProfDetail('currentJobTitle', e.target.value)} placeholder="Backend Developer" />
                        </div>
                    </div>
                    <div className="form-field">
                        <label htmlFor="pf-prevTitles">Previous job titles (comma separated)</label>
                        <input id="pf-prevTitles" className="form-input" value={toCommaString(form.professionalDetails.previousJobTitles)} onChange={(e) => updateProfDetail('previousJobTitles', toList(e.target.value))} />
                    </div>
                    <div className="form-field">
                        <label htmlFor="pf-background">Professional background</label>
                        <textarea id="pf-background" className="form-input" rows={3} value={form.professionalDetails.background} onChange={(e) => updateProfDetail('background', e.target.value)} />
                    </div>
                    <div className="form-field">
                        <label htmlFor="pf-expertise">Main areas of expertise (comma separated)</label>
                        <input id="pf-expertise" className="form-input" value={toCommaString(form.professionalDetails.areasOfExpertise)} onChange={(e) => updateProfDetail('areasOfExpertise', toList(e.target.value))} />
                    </div>
                    <div className="form-field">
                        <label htmlFor="pf-careerAch">Career achievements (one per line)</label>
                        <textarea id="pf-careerAch" className="form-input" rows={3} value={toLineString(form.professionalDetails.careerAchievements)} onChange={(e) => updateProfDetail('careerAchievements', toList(e.target.value))} />
                    </div>
                    <div className="form-field">
                        <label htmlFor="pf-industry">Industry experience (comma separated)</label>
                        <input id="pf-industry" className="form-input" value={toCommaString(form.professionalDetails.industryExperience)} onChange={(e) => updateProfDetail('industryExperience', toList(e.target.value))} />
                    </div>
                </section>
            )}

            {activeSection === 'education' && (
                <section className="surface-card stack-form" aria-label="Education">
                    <div className="job-card__header">
                        <h2>Education</h2>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => addItem('education', {
                                institution: '', degree: '', fieldOfStudy: '', startYear: '', graduationYear: '', currentlyStudying: false, grade: '', coursework: [], description: ''
                            })}
                        >
                            Add Education
                        </button>
                    </div>
                    {form.education.map((ed, idx) => (
                        <div key={idx} className="surface-card stack-form">
                            <div className="job-card__header">
                                <strong>Education #{idx + 1}</strong>
                                <button type="button" className="button secondary-button" onClick={() => removeItem('education', idx)}>Remove</button>
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`edu-inst-${idx}`}>Institution name</label>
                                    <input id={`edu-inst-${idx}`} className="form-input" value={ed.institution} onChange={(e) => updateItem('education', idx, 'institution', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`edu-deg-${idx}`}>Degree</label>
                                    <input id={`edu-deg-${idx}`} className="form-input" value={ed.degree} onChange={(e) => updateItem('education', idx, 'degree', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`edu-field-${idx}`}>Specialisation</label>
                                    <input id={`edu-field-${idx}`} className="form-input" value={ed.fieldOfStudy} onChange={(e) => updateItem('education', idx, 'fieldOfStudy', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`edu-grade-${idx}`}>Grade / CGPA / Percentage</label>
                                    <input id={`edu-grade-${idx}`} className="form-input" value={ed.grade} onChange={(e) => updateItem('education', idx, 'grade', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`edu-start-${idx}`}>Start year</label>
                                    <input id={`edu-start-${idx}`} className="form-input" value={ed.startYear} onChange={(e) => updateItem('education', idx, 'startYear', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`edu-end-${idx}`}>End year</label>
                                    <input id={`edu-end-${idx}`} className="form-input" value={ed.graduationYear} onChange={(e) => updateItem('education', idx, 'graduationYear', e.target.value)} />
                                </div>
                            </div>
                            <label className="badge-row">
                                <input type="checkbox" checked={ed.currentlyStudying} onChange={(e) => updateItem('education', idx, 'currentlyStudying', e.target.checked)} />
                                <span>Currently studying here</span>
                            </label>
                            <div className="form-field">
                                <label htmlFor={`edu-cw-${idx}`}>Relevant coursework (comma separated)</label>
                                <input id={`edu-cw-${idx}`} className="form-input" value={toCommaString(ed.coursework)} onChange={(e) => updateItem('education', idx, 'coursework', toList(e.target.value))} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`edu-desc-${idx}`}>Additional description</label>
                                <textarea id={`edu-desc-${idx}`} className="form-input" rows={2} value={ed.description} onChange={(e) => updateItem('education', idx, 'description', e.target.value)} />
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {activeSection === 'experience' && (
                <section className="surface-card stack-form" aria-label="Work Experience">
                    <div className="job-card__header">
                        <h2>Work Experience</h2>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => addItem('experience', {
                                company: '', role: '', employmentType: '', location: '', startDate: '', endDate: '', currentlyWorking: false, detailedDescription: '', responsibilities: [], achievements: [], technologies: [], tools: [], skillsDemonstrated: [], quantifiableResults: [], additionalContext: ''
                            })}
                        >
                            Add Experience
                        </button>
                    </div>
                    {form.experience.map((ex, idx) => (
                        <div key={idx} className="surface-card stack-form">
                            <div className="job-card__header">
                                <strong>Experience #{idx + 1}</strong>
                                <button type="button" className="button secondary-button" onClick={() => removeItem('experience', idx)}>Remove</button>
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`exp-comp-${idx}`}>Company name</label>
                                    <input id={`exp-comp-${idx}`} className="form-input" value={ex.company} onChange={(e) => updateItem('experience', idx, 'company', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-role-${idx}`}>Job title</label>
                                    <input id={`exp-role-${idx}`} className="form-input" value={ex.role} onChange={(e) => updateItem('experience', idx, 'role', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-type-${idx}`}>Employment type</label>
                                    <input id={`exp-type-${idx}`} className="form-input" value={ex.employmentType} onChange={(e) => updateItem('experience', idx, 'employmentType', e.target.value)} placeholder="Full-time / Internship" />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-loc-${idx}`}>Location</label>
                                    <input id={`exp-loc-${idx}`} className="form-input" value={ex.location} onChange={(e) => updateItem('experience', idx, 'location', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-start-${idx}`}>Start date</label>
                                    <input id={`exp-start-${idx}`} className="form-input" value={ex.startDate} onChange={(e) => updateItem('experience', idx, 'startDate', e.target.value)} placeholder="2024-01" />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-end-${idx}`}>End date</label>
                                    <input id={`exp-end-${idx}`} className="form-input" value={ex.endDate} onChange={(e) => updateItem('experience', idx, 'endDate', e.target.value)} placeholder="2025-06 or Present" />
                                </div>
                            </div>
                            <label className="badge-row">
                                <input type="checkbox" checked={ex.currentlyWorking} onChange={(e) => updateItem('experience', idx, 'currentlyWorking', e.target.checked)} />
                                <span>Currently working here</span>
                            </label>
                            <div className="form-field">
                                <label htmlFor={`exp-desc-${idx}`}>Complete job description (systems built, problems solved, collaboration)</label>
                                <textarea id={`exp-desc-${idx}`} className="form-input" rows={5} value={ex.detailedDescription} onChange={(e) => updateItem('experience', idx, 'detailedDescription', e.target.value)} placeholder="Describe what you built, owned, and delivered in detail..." />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`exp-resp-${idx}`}>Responsibilities (one per line)</label>
                                <textarea id={`exp-resp-${idx}`} className="form-input" rows={3} value={toLineString(ex.responsibilities)} onChange={(e) => updateItem('experience', idx, 'responsibilities', toList(e.target.value))} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`exp-ach-${idx}`}>Achievements (one per line)</label>
                                <textarea id={`exp-ach-${idx}`} className="form-input" rows={3} value={toLineString(ex.achievements)} onChange={(e) => updateItem('experience', idx, 'achievements', toList(e.target.value))} />
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`exp-tech-${idx}`}>Technologies used (comma separated)</label>
                                    <input id={`exp-tech-${idx}`} className="form-input" value={toCommaString(ex.technologies)} onChange={(e) => updateItem('experience', idx, 'technologies', toList(e.target.value))} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-tools-${idx}`}>Tools used (comma separated)</label>
                                    <input id={`exp-tools-${idx}`} className="form-input" value={toCommaString(ex.tools)} onChange={(e) => updateItem('experience', idx, 'tools', toList(e.target.value))} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-skills-${idx}`}>Skills demonstrated (comma separated)</label>
                                    <input id={`exp-skills-${idx}`} className="form-input" value={toCommaString(ex.skillsDemonstrated)} onChange={(e) => updateItem('experience', idx, 'skillsDemonstrated', toList(e.target.value))} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`exp-res-${idx}`}>Quantifiable results (comma or newline separated)</label>
                                    <input id={`exp-res-${idx}`} className="form-input" value={toCommaString(ex.quantifiableResults)} onChange={(e) => updateItem('experience', idx, 'quantifiableResults', toList(e.target.value))} />
                                </div>
                            </div>
                            <div className="form-field">
                                <label htmlFor={`exp-ctx-${idx}`}>Additional context</label>
                                <textarea id={`exp-ctx-${idx}`} className="form-input" rows={2} value={ex.additionalContext} onChange={(e) => updateItem('experience', idx, 'additionalContext', e.target.value)} />
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {activeSection === 'projects' && (
                <section className="surface-card stack-form" aria-label="Projects">
                    <div className="job-card__header">
                        <h2>Projects</h2>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => addItem('projects', {
                                name: '', projectType: '', overview: '', description: '', problemSolved: '', personalImplementation: '', responsibilities: [], architecture: '', technologies: [], tools: [], keyFeatures: [], challenges: '', solutions: '', results: '', url: '', liveUrl: '', startDate: '', completionDate: '', isTeamProject: false, teamSize: ''
                            })}
                        >
                            Add Project
                        </button>
                    </div>
                    {form.projects.map((pr, idx) => (
                        <div key={idx} className="surface-card stack-form">
                            <div className="job-card__header">
                                <strong>Project #{idx + 1}</strong>
                                <button type="button" className="button secondary-button" onClick={() => removeItem('projects', idx)}>Remove</button>
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`proj-name-${idx}`}>Project name</label>
                                    <input id={`proj-name-${idx}`} className="form-input" value={pr.name} onChange={(e) => updateItem('projects', idx, 'name', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`proj-type-${idx}`}>Project type</label>
                                    <input id={`proj-type-${idx}`} className="form-input" value={pr.projectType} onChange={(e) => updateItem('projects', idx, 'projectType', e.target.value)} placeholder="Web App / API / ML" />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`proj-url-${idx}`}>GitHub URL</label>
                                    <input id={`proj-url-${idx}`} className="form-input" value={pr.url} onChange={(e) => updateItem('projects', idx, 'url', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`proj-live-${idx}`}>Live project URL</label>
                                    <input id={`proj-live-${idx}`} className="form-input" value={pr.liveUrl} onChange={(e) => updateItem('projects', idx, 'liveUrl', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`proj-start-${idx}`}>Start date</label>
                                    <input id={`proj-start-${idx}`} className="form-input" value={pr.startDate} onChange={(e) => updateItem('projects', idx, 'startDate', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`proj-end-${idx}`}>Completion date</label>
                                    <input id={`proj-end-${idx}`} className="form-input" value={pr.completionDate} onChange={(e) => updateItem('projects', idx, 'completionDate', e.target.value)} />
                                </div>
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-over-${idx}`}>Project overview</label>
                                <input id={`proj-over-${idx}`} className="form-input" value={pr.overview} onChange={(e) => updateItem('projects', idx, 'overview', e.target.value)} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-desc-${idx}`}>Complete project description</label>
                                <textarea id={`proj-desc-${idx}`} className="form-input" rows={4} value={pr.description} onChange={(e) => updateItem('projects', idx, 'description', e.target.value)} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-prob-${idx}`}>Problem being solved</label>
                                <textarea id={`proj-prob-${idx}`} className="form-input" rows={2} value={pr.problemSolved} onChange={(e) => updateItem('projects', idx, 'problemSolved', e.target.value)} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-impl-${idx}`}>What you personally implemented</label>
                                <textarea id={`proj-impl-${idx}`} className="form-input" rows={3} value={pr.personalImplementation} onChange={(e) => updateItem('projects', idx, 'personalImplementation', e.target.value)} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-arch-${idx}`}>Technical architecture</label>
                                <textarea id={`proj-arch-${idx}`} className="form-input" rows={2} value={pr.architecture} onChange={(e) => updateItem('projects', idx, 'architecture', e.target.value)} />
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`proj-tech-${idx}`}>Technologies & frameworks (comma separated)</label>
                                    <input id={`proj-tech-${idx}`} className="form-input" value={toCommaString(pr.technologies)} onChange={(e) => updateItem('projects', idx, 'technologies', toList(e.target.value))} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`proj-tools-${idx}`}>Tools & platforms (comma separated)</label>
                                    <input id={`proj-tools-${idx}`} className="form-input" value={toCommaString(pr.tools)} onChange={(e) => updateItem('projects', idx, 'tools', toList(e.target.value))} />
                                </div>
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-feat-${idx}`}>Key features (one per line)</label>
                                <textarea id={`proj-feat-${idx}`} className="form-input" rows={2} value={toLineString(pr.keyFeatures)} onChange={(e) => updateItem('projects', idx, 'keyFeatures', toList(e.target.value))} />
                            </div>
                            <div className="form-field">
                                <label htmlFor={`proj-res-${idx}`}>Results & achievements</label>
                                <textarea id={`proj-res-${idx}`} className="form-input" rows={2} value={pr.results} onChange={(e) => updateItem('projects', idx, 'results', e.target.value)} />
                            </div>
                            <div className="badge-row">
                                <label className="badge-row">
                                    <input type="checkbox" checked={pr.isTeamProject} onChange={(e) => updateItem('projects', idx, 'isTeamProject', e.target.checked)} />
                                    <span>Team project</span>
                                </label>
                                {pr.isTeamProject && (
                                    <input type="number" min="2" className="form-input" style={{ maxWidth: '120px' }} placeholder="Team size" value={pr.teamSize} onChange={(e) => updateItem('projects', idx, 'teamSize', e.target.value)} />
                                )}
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {activeSection === 'skills' && (
                <section className="surface-card stack-form" aria-label="Technical Skills">
                    <h2>Skills</h2>
                    <p className="muted-text">Enter comma-separated skills per category.</p>
                    <div className="grid-auto">
                        {SKILL_CATEGORIES.map((cat) => (
                            <div className="form-field" key={cat.key}>
                                <label htmlFor={`sk-${cat.key}`}>{cat.label}</label>
                                <input
                                    id={`sk-${cat.key}`}
                                    className="form-input"
                                    value={toCommaString(form.skills[cat.key])}
                                    onChange={(e) => setForm((prev) => ({
                                        ...prev,
                                        skills: { ...prev.skills, [cat.key]: toList(e.target.value) }
                                    }))}
                                />
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {activeSection === 'certifications' && (
                <section className="surface-card stack-form" aria-label="Certifications">
                    <div className="job-card__header">
                        <h2>Certifications</h2>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => addItem('certificationDetails', {
                                name: '', issuer: '', issueDate: '', expirationDate: '', credentialId: '', credentialUrl: '', description: ''
                            })}
                        >
                            Add Certification
                        </button>
                    </div>
                    {form.certificationDetails.map((cert, idx) => (
                        <div key={idx} className="surface-card stack-form">
                            <div className="job-card__header">
                                <strong>Certification #{idx + 1}</strong>
                                <button type="button" className="button secondary-button" onClick={() => removeItem('certificationDetails', idx)}>Remove</button>
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`cert-name-${idx}`}>Certification name</label>
                                    <input id={`cert-name-${idx}`} className="form-input" value={cert.name} onChange={(e) => updateItem('certificationDetails', idx, 'name', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`cert-issuer-${idx}`}>Issuing organisation</label>
                                    <input id={`cert-issuer-${idx}`} className="form-input" value={cert.issuer} onChange={(e) => updateItem('certificationDetails', idx, 'issuer', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`cert-date-${idx}`}>Issue date</label>
                                    <input id={`cert-date-${idx}`} className="form-input" value={cert.issueDate} onChange={(e) => updateItem('certificationDetails', idx, 'issueDate', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`cert-id-${idx}`}>Credential ID</label>
                                    <input id={`cert-id-${idx}`} className="form-input" value={cert.credentialId} onChange={(e) => updateItem('certificationDetails', idx, 'credentialId', e.target.value)} />
                                </div>
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {activeSection === 'achievements' && (
                <section className="surface-card stack-form" aria-label="Achievements and Additional Info">
                    <div className="job-card__header">
                        <h2>Achievements & Additional Information</h2>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => addItem('achievements', { title: '', description: '', date: '', organization: '', metrics: '' })}
                        >
                            Add Achievement
                        </button>
                    </div>
                    {form.achievements.map((ach, idx) => (
                        <div key={idx} className="surface-card stack-form">
                            <div className="job-card__header">
                                <strong>Achievement #{idx + 1}</strong>
                                <button type="button" className="button secondary-button" onClick={() => removeItem('achievements', idx)}>Remove</button>
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`ach-title-${idx}`}>Achievement title</label>
                                    <input id={`ach-title-${idx}`} className="form-input" value={ach.title} onChange={(e) => updateItem('achievements', idx, 'title', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`ach-org-${idx}`}>Organisation</label>
                                    <input id={`ach-org-${idx}`} className="form-input" value={ach.organization || ''} onChange={(e) => updateItem('achievements', idx, 'organization', e.target.value)} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`ach-metrics-${idx}`}>Metrics or outcomes</label>
                                    <input id={`ach-metrics-${idx}`} className="form-input" value={ach.metrics || ''} onChange={(e) => updateItem('achievements', idx, 'metrics', e.target.value)} />
                                </div>
                            </div>
                            <div className="form-field">
                                <label htmlFor={`ach-desc-${idx}`}>Description</label>
                                <textarea id={`ach-desc-${idx}`} className="form-input" rows={2} value={ach.description} onChange={(e) => updateItem('achievements', idx, 'description', e.target.value)} />
                            </div>
                        </div>
                    ))}
                    <div className="grid-auto">
                        <div className="form-field">
                            <label htmlFor="add-awards">Awards (comma separated)</label>
                            <input id="add-awards" className="form-input" value={toCommaString(form.additionalInfo.awards)} onChange={(e) => setForm((p) => ({ ...p, additionalInfo: { ...p.additionalInfo, awards: toList(e.target.value) } }))} />
                        </div>
                        <div className="form-field">
                            <label htmlFor="add-pub">Publications (comma separated)</label>
                            <input id="add-pub" className="form-input" value={toCommaString(form.additionalInfo.publications)} onChange={(e) => setForm((p) => ({ ...p, additionalInfo: { ...p.additionalInfo, publications: toList(e.target.value) } }))} />
                        </div>
                        <div className="form-field">
                            <label htmlFor="add-oss">Open-source contributions (comma separated)</label>
                            <input id="add-oss" className="form-input" value={toCommaString(form.additionalInfo.openSource)} onChange={(e) => setForm((p) => ({ ...p, additionalInfo: { ...p.additionalInfo, openSource: toList(e.target.value) } }))} />
                        </div>
                        <div className="form-field">
                            <label htmlFor="add-lang">Languages known (comma separated)</label>
                            <input id="add-lang" className="form-input" value={toCommaString(form.additionalInfo.languagesKnown)} onChange={(e) => setForm((p) => ({ ...p, additionalInfo: { ...p.additionalInfo, languagesKnown: toList(e.target.value) } }))} />
                        </div>
                    </div>
                </section>
            )}

            {activeSection === 'jobProfile' && (
                <section className="surface-card stack-form" aria-label="My Job Profile">
                    <div className="job-card__header">
                        <div>
                            <h2>My Job Profile</h2>
                            <p className="muted-text">Define the roles you want next (kept separate from your verified work history).</p>
                        </div>
                        <button
                            type="button"
                            className="button secondary-button"
                            onClick={() => addItem('targetJobProfiles', {
                                targetTitle: '', alternativeTitles: [], careerDirection: '', preferredIndustries: [], preferredCompanies: [], preferredLocations: [], workMode: 'any', minSalary: '', maxSalary: '', employmentType: '', experienceLevel: '', preferredTechnologies: [], requiredSkills: [], desirableSkills: [], skillsToDevelop: [], careerObjectives: '', jobDescriptionPreferences: ''
                            })}
                        >
                            Add Target Role
                        </button>
                    </div>
                    {form.targetJobProfiles.map((tp, idx) => (
                        <div key={idx} className="surface-card stack-form">
                            <div className="job-card__header">
                                <strong>Target Role #{idx + 1}</strong>
                                <button type="button" className="button secondary-button" onClick={() => removeItem('targetJobProfiles', idx)}>Remove</button>
                            </div>
                            <div className="grid-auto">
                                <div className="form-field">
                                    <label htmlFor={`tp-title-${idx}`}>Target job title</label>
                                    <input id={`tp-title-${idx}`} className="form-input" value={tp.targetTitle} onChange={(e) => updateItem('targetJobProfiles', idx, 'targetTitle', e.target.value)} placeholder="Backend Developer" />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`tp-alt-${idx}`}>Alternative titles (comma separated)</label>
                                    <input id={`tp-alt-${idx}`} className="form-input" value={toCommaString(tp.alternativeTitles)} onChange={(e) => updateItem('targetJobProfiles', idx, 'alternativeTitles', toList(e.target.value))} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`tp-loc-${idx}`}>Preferred locations (comma separated)</label>
                                    <input id={`tp-loc-${idx}`} className="form-input" value={toCommaString(tp.preferredLocations)} onChange={(e) => updateItem('targetJobProfiles', idx, 'preferredLocations', toList(e.target.value))} placeholder="Bengaluru, Remote" />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`tp-mode-${idx}`}>Work mode preference</label>
                                    <select id={`tp-mode-${idx}`} className="form-input" value={tp.workMode || 'any'} onChange={(e) => updateItem('targetJobProfiles', idx, 'workMode', e.target.value)}>
                                        <option value="any">Any</option>
                                        <option value="remote">Remote</option>
                                        <option value="hybrid">Hybrid</option>
                                        <option value="onsite">Onsite</option>
                                    </select>
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`tp-tech-${idx}`}>Preferred technologies (comma separated)</label>
                                    <input id={`tp-tech-${idx}`} className="form-input" value={toCommaString(tp.preferredTechnologies)} onChange={(e) => updateItem('targetJobProfiles', idx, 'preferredTechnologies', toList(e.target.value))} />
                                </div>
                                <div className="form-field">
                                    <label htmlFor={`tp-dev-${idx}`}>Skills to develop (comma separated)</label>
                                    <input id={`tp-dev-${idx}`} className="form-input" value={toCommaString(tp.skillsToDevelop)} onChange={(e) => updateItem('targetJobProfiles', idx, 'skillsToDevelop', toList(e.target.value))} />
                                </div>
                            </div>
                            <div className="form-field">
                                <label htmlFor={`tp-obj-${idx}`}>Career objectives</label>
                                <textarea id={`tp-obj-${idx}`} className="form-input" rows={2} value={tp.careerObjectives} onChange={(e) => updateItem('targetJobProfiles', idx, 'careerObjectives', e.target.value)} />
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {activeSection === 'review' && (
                <section className="surface-card stack-form" aria-label="Review and Confirm">
                    <h2>Review & Confirm</h2>
                    <dl className="info-list">
                        <div><dt>Name</dt><dd>{form.personalInfo.fullName || 'Not provided'}</dd></div>
                        <div><dt>Email</dt><dd>{form.personalInfo.email || 'Not provided'}</dd></div>
                        <div><dt>Experience entries</dt><dd>{form.experience.length}</dd></div>
                        <div><dt>Projects</dt><dd>{form.projects.length}</dd></div>
                        <div><dt>Education entries</dt><dd>{form.education.length}</dd></div>
                        <div><dt>Target job roles</dt><dd>{form.targetJobProfiles.length}</dd></div>
                    </dl>
                    <div className="action-row">
                        <button type="submit" className="button primary-button" disabled={saving}>
                            {saving ? 'Saving...' : submitLabel}
                        </button>
                        {secondaryAction}
                    </div>
                </section>
            )}

            <div className="action-row" style={{ justifyContent: 'space-between' }}>
                <button
                    type="button"
                    className="button secondary-button"
                    disabled={currentIndex <= 0}
                    onClick={() => setActiveSection(SECTIONS[currentIndex - 1].id)}
                >
                    Previous section
                </button>
                <div className="action-row">
                    {activeSection !== 'review' && (
                        <button type="submit" className="button secondary-button" disabled={saving}>
                            {saving ? 'Saving...' : submitLabel}
                        </button>
                    )}
                    {currentIndex < SECTIONS.length - 1 && (
                        <button
                            type="button"
                            className="button primary-button"
                            onClick={() => setActiveSection(SECTIONS[currentIndex + 1].id)}
                        >
                            Next section
                        </button>
                    )}
                </div>
            </div>
        </form>
    );
}

export default ProfileBuilderForm;
