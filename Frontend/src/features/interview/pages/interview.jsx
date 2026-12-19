import { Link } from "react-router";
import "../style/interview.scss";
import { useInterview } from "../hooks/useinterview.js";
import { useState,useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import { generateResumePdf } from "../services/interview.api.js";

const getQuestionCount = (report) =>
  (report.technicalQuestions?.length ?? 0) +
  (report.behavioralQuestions?.length ?? 0);

function QuestionList({ title, questions, type }) {
  return (
    <section className="report-section" aria-label={title}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">{type}</p>
          <h2>{title}</h2>
        </div>
        <span className="section-count">
          {questions.length} {questions.length === 1 ? "question" : "questions"}
        </span>
      </div>

      <div className="question-list">
        {questions.map((item, index) => (
          <details className="question-card" key={`${type}-${index}`}>
            <summary>
              <span className="question-number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="question-title">{item.question}</span>
              <span className="expand-icon" aria-hidden="true">+</span>
            </summary>
            <div className="question-content">
              <div>
                <h3>What this question explores</h3>
                <p>{item.intention}</p>
              </div>
              <div>
                <h3>Suggested answer direction</h3>
                <p>{item.answer}</p>
              </div>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

function Interview() {
  const [activeNav, setActiveNav] = useState("technical");
  const [generatingResume, setGeneratingResume] = useState(false);
  const [resumeError, setResumeError] = useState("");
  const { report, getReportById } = useInterview();
  const { interviewId } = useParams();

  useEffect(() => {
    if (interviewId) {
      getReportById(interviewId);
    }
  },[interviewId])

  if (!report) {
    return (
      <main className="interview-report">
        <div className="report-shell" role="status">
          Loading interview report...
        </div>
      </main>
    );
  }

  const score = Math.max(0, Math.min(100, report.matchScore ?? 0));
  const skillGaps = report.skillGaps ?? [];
  const technicalQuestions = report.technicalQuestions ?? [];
  const behavioralQuestions = report.behavioralQuestions ?? [];
  const preparationPlan = report.preparationPlan ?? [];

  const handleGenerateResume = async () => {
    setGeneratingResume(true);
    setResumeError("");
    try {
      const pdfBlob = await generateResumePdf(interviewId);
      const downloadUrl = window.URL.createObjectURL(pdfBlob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `resume_${interviewId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
    } catch (error) {
      const responseData = error.response?.data;
      if (responseData instanceof Blob) {
        try {
          const errorBody = JSON.parse(await responseData.text());
          setResumeError(errorBody.message || "Could not generate your resume.");
        } catch {
          setResumeError("Could not generate your resume. Please try again.");
        }
      } else {
        setResumeError(responseData?.message || "Could not generate your resume. Please try again.");
      }
    } finally {
      setGeneratingResume(false);
    }
  };



  return (
    <main className="interview-report">
      <div className="report-shell">
        <nav className="report-topbar" aria-label="Report navigation">
          <Link className="back-link" to="/">
            <span aria-hidden="true">←</span> Back to workspace
          </Link>
          <span className="preview-label">Personalized interview plan</span>
        </nav>

        <header className="report-header">
          <div>
            <p className="eyebrow">YOUR PREPARATION DASHBOARD</p>
            <h1>Your interview <span>game plan</span></h1>
            <p className="report-intro">
              A focused roadmap built around the role, your experience, and the
              areas that will make the biggest difference.
            </p>
          </div>
          <div className="report-actions">
            <button
              className="header-action"
              type="button"
              onClick={handleGenerateResume}
              disabled={generatingResume}
              aria-busy={generatingResume}
            >
              {generatingResume ? "Generating resume..." : "Generate & download resume"}
              <span aria-hidden="true">{generatingResume ? "…" : "↓"}</span>
            </button>
            <a className="header-action" href="#preparation-plan">
              View preparation plan <span aria-hidden="true">↓</span>
            </a>
          </div>
        </header>
        {resumeError && <p className="resume-error" role="alert">{resumeError}</p>}

        <section className="overview-grid" aria-label="Report overview">
          <article className="score-card">
            <div
              className="score-ring"
              style={{ "--score": `${score}%` }}
              role="img"
              aria-label={`Role match score: ${score} percent`}
            >
              <div className="score-inner">
                <strong>{score}</strong>
                <span>match</span>
              </div>
            </div>
            <div className="score-copy">
              <p className="eyebrow">ROLE ALIGNMENT</p>
              <h2>A solid foundation</h2>
              <p>
                Your experience aligns well with this role. Focus your prep on
                the skill gaps below.
              </p>
            </div>
          </article>

          <article className="stat-card">
            <span className="stat-icon" aria-hidden="true">✦</span>
            <strong>{getQuestionCount(report)}</strong>
            <span>practice questions</span>
          </article>

          <article className="stat-card">
            <span className="stat-icon" aria-hidden="true">◎</span>
            <strong>{skillGaps.length}</strong>
            <span>focus areas</span>
          </article>

          <article className="stat-card">
            <span className="stat-icon" aria-hidden="true">◷</span>
            <strong>{preparationPlan.length}</strong>
            <span>days in your plan</span>
          </article>
        </section>

        <section className="context-card report-section" aria-label="Your interview context">
          <div className="section-heading">
            <div>
              <p className="eyebrow">THE ROLE & YOUR PROFILE</p>
              <h2>Interview context</h2>
            </div>
          </div>
          <div className="context-grid">
            <article className="context-item">
              <span className="context-icon" aria-hidden="true">▤</span>
              <div>
                <h3>Job description</h3>
                {report.jobUrl && (
                  <a href={report.jobUrl} target="_blank" rel="noopener noreferrer">
                    View original job posting
                  </a>
                )}
                <p>{report.jobDescription || "No job description provided."}</p>
              </div>
            </article>
            <article className="context-item">
              <span className="context-icon" aria-hidden="true">▧</span>
              <div>
                <h3>Resume</h3>
                <p>{report.resume || "No resume provided."}</p>
              </div>
            </article>
            <article className="context-item context-item-wide">
              <span className="context-icon" aria-hidden="true">☻</span>
              <div>
                <h3>Self-description</h3>
                <p>{report.selfDescription || "No self-description provided."}</p>
              </div>
            </article>
          </div>
        </section>

        <section className="report-section skills-section" aria-label="Skill gaps">
          <div className="section-heading">
            <div>
              <p className="eyebrow">WHERE TO FOCUS</p>
              <h2>Your growth opportunities</h2>
            </div>
            <span className="section-count">{skillGaps.length} focus areas</span>
          </div>
          {skillGaps.length > 0 ? (
            <div className="skill-list">
              {skillGaps.map((gap) => (
                <article className="skill-card" key={gap.skill}>
                  <span className="skill-mark" aria-hidden="true">↗</span>
                  <span className="skill-name">{gap.skill}</span>
                  <span className={`severity severity-${gap.severity}`}>
                    {gap.severity} priority
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <p className="empty-message">No skill gaps were identified.</p>
          )}
        </section>

        <div className="questions-grid">
          <QuestionList
            title="Technical questions"
            questions={technicalQuestions}
            type="PRACTICE"
          />
          <QuestionList
            title="Behavioral questions"
            questions={behavioralQuestions}
            type="PEOPLE & PROCESS"
          />
        </div>

        <section
          className="report-section preparation-section"
          id="preparation-plan"
          aria-label="Preparation plan"
        >
          <div className="section-heading">
            <div>
              <p className="eyebrow">YOUR NEXT STEPS</p>
              <h2>Preparation roadmap</h2>
            </div>
            <span className="section-count">A plan you can act on</span>
          </div>
          {preparationPlan.length > 0 ? (
            <ol className="roadmap">
              {preparationPlan.map((day) => (
                <li className="roadmap-day" key={day.day}>
                  <div className="day-marker">
                    <span>DAY</span>
                    <strong>{day.day}</strong>
                  </div>
                  <div className="day-content">
                    <h3>{day.focus}</h3>
                    <ul>
                      {(day.tasks ?? []).flat().map((task, index) => (
                        <li key={`${day.day}-${index}`}>
                          <span aria-hidden="true">✓</span>{task}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="empty-message">Your preparation roadmap will appear here.</p>
          )}
        </section>

        <footer className="report-footer">
          <p>Small, consistent practice makes a confident interview.</p>
          <Link className="back-link" to="/">Return to workspace <span aria-hidden="true">→</span></Link>
        </footer>
      </div>
    </main>
  );
}

export default Interview;
