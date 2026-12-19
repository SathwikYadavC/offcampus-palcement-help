import React from 'react';
import { Link } from 'react-router';
import { IconChart, IconDocument, IconSend, IconSpark } from '../../../components/icons.jsx';

const FEATURES = [
    {
        title: 'Resume Intelligence',
        description: 'Upload your PDF and get a structured profile with skills, experience, and a match-ready summary.',
        icon: <IconDocument size={22} />
    },
    {
        title: 'Smart Job Matching',
        description: 'We score every job against your profile and show you exactly which skills are missing.',
        icon: <IconChart size={22} />
    },
    {
        title: 'Tailored Resumes',
        description: 'Every application gets a resume reordered and rephrased for the job — grounded in what you actually did.',
        icon: <IconSpark size={22} />
    },
    {
        title: 'Human-Approved Auto-Apply',
        description: 'We fill the form, you approve, we submit. Never a surprise application.',
        icon: <IconSend size={22} />
    }
];

const STEPS = [
    {
        title: 'Upload your resume',
        description: 'PDF upload + AI analysis in seconds.'
    },
    {
        title: 'Discover matching jobs',
        description: 'One click pulls jobs from supported sources, scored and ranked.'
    },
    {
        title: 'Review your application',
        description: 'See the tailored resume, cover letter, and answers before submitting.'
    },
    {
        title: 'Approve and submit',
        description: 'Two-step approval. You stay in control.'
    }
];

function LandingPage() {
    return (
        <main className="applymate-page landing-page">
            <div className="page-shell">
                <section className="landing-hero">
                    <p className="eyebrow">AI-POWERED JOB APPLICATION PLATFORM</p>
                    <h1>
                        Find the right jobs. <span>Tailor your resume.</span> Apply with confidence.
                    </h1>
                    <p className="hero-subhead">
                        ApplyMate AI turns your resume into a verified profile, scores opportunities against
                        your skills, and prepares grounded applications with human approval at every step.
                    </p>
                    <div className="hero-actions">
                        <Link className="button primary-button" to="/signup">Get started — it&apos;s free</Link>
                        <a className="button secondary-button" href="#how-it-works">See how it works</a>
                    </div>
                    <p className="muted-text" style={{ marginTop: '0.85rem', fontSize: '0.85rem' }}>
                        No credit card required · Human approval before every submission
                    </p>

                    <div className="surface-card landing-hero-preview" aria-hidden="true">
                        <div className="job-card__header">
                            <div>
                                <strong>Senior Backend Engineer</strong>
                                <p className="muted-text">Acme Cloud · Remote</p>
                            </div>
                            <span className="chip badge-green match-badge">84% match</span>
                        </div>
                        <div className="chip-list" style={{ marginBottom: '0.75rem' }}>
                            <span className="chip badge-green">Node.js</span>
                            <span className="chip badge-green">PostgreSQL</span>
                            <span className="chip badge-amber">Missing: Kubernetes</span>
                        </div>
                        <div className="skeleton skeleton--line" />
                    </div>
                </section>

                <section aria-label="Platform capabilities">
                    <p className="section-label">CAPABILITIES</p>
                    <div className="feature-grid">
                        {FEATURES.map((feat) => (
                            <article className="surface-card feature-card" key={feat.title}>
                                <div className="icon-tile" style={{ marginBottom: '0.75rem' }}>{feat.icon}</div>
                                <h2>{feat.title}</h2>
                                <p>{feat.description}</p>
                            </article>
                        ))}
                    </div>
                </section>

                <section id="how-it-works" className="surface-card how-it-works" aria-label="How it works">
                    <p className="section-label">HOW IT WORKS</p>
                    <h2>Four steps from PDF to verified submission</h2>
                    <ol className="steps-list grid-auto" style={{ marginTop: '1rem' }}>
                        {STEPS.map((step, index) => (
                            <li key={step.title} style={{ alignItems: 'flex-start', flexDirection: 'column', gap: '0.35rem' }}>
                                <span className="step-num">{String(index + 1).padStart(2, '0')}</span>
                                <strong>{step.title}</strong>
                                <span className="muted-text">{step.description}</span>
                            </li>
                        ))}
                    </ol>
                </section>

                <section className="surface-card footer-cta">
                    <div>
                        <h2>Ready to apply smarter?</h2>
                        <p className="muted-text">
                            Already have an account? <Link to="/login">Log in</Link>
                        </p>
                    </div>
                    <Link className="button primary-button" to="/signup">Sign up — it&apos;s free</Link>
                </section>

                <footer style={{ textAlign: 'center', marginTop: '2rem' }} className="muted-text">
                    ApplyMate AI — Built for job seekers ·{' '}
                    <Link to="/login">Log In</Link> · <Link to="/signup">Sign Up</Link>
                </footer>
            </div>
        </main>
    );
}

export default LandingPage;
