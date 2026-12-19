import React, { useState, useRef } from "react";
import { useInterview } from "../hooks/useinterview.js";
import "../style/home.scss";
import { useNavigate, Link } from "react-router";
import { useAuth } from "../../auth/hooks/useAuth.js";

const Home = () => {

  const {loading, generateReport, reports} = useInterview();
  const {user, updateUserSkills} = useAuth();
  const [jobInputMode, setJobInputMode] = useState("description");
  const [jobDescription, setJobDescription] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [selfDescription, setSelfDescription] = useState("");
  const [resumeName, setResumeName] = useState("");
  const [submitError, setSubmitError] = useState("");
  const resumeInputRef = useRef();

  const navigate = useNavigate();

  const handleGenerateReport = async () => {
    setSubmitError("");
    const hasJobDetails = jobInputMode === "description" ? jobDescription.trim() : jobUrl.trim();
    if (!hasJobDetails) {
      setSubmitError(jobInputMode === "description"
        ? "Paste a job description or switch to job link."
        : "Enter a job posting link.");
      return;
    }

    try {
      const resumeFile = resumeInputRef.current.files[0];
      const data = await generateReport({
        jobDescription: jobInputMode === "description" ? jobDescription : "",
        jobUrl: jobInputMode === "link" ? jobUrl : "",
        selfDescription,
        resumeFile
      });
      if (resumeFile) {
        updateUserSkills(data.profileSkills);
      }
      navigate(`/interview/${data.interviewReport._id}`);
    } catch (error) {
      setSubmitError(error.response?.data?.message || "Could not generate your interview plan. Please try again.");
    }
  }

  if (loading) {
    return (
      <main className="loading-screen" role="status" aria-live="polite">
        <div className="loading-spinner" aria-hidden="true"></div>
        <p>Creating your personalized interview plan...</p>
      </main>
    );
  }

  

  return (
    <main className="home">
      <div className="home-shell">
        <header className="home-heading">
          <h1>
            Create Your Custom <span>Interview Plan</span>
          </h1>
          <p>
            Let AI analyze the job requirements and your unique profile to
            <br className="desktop-break" /> build a winning strategy.
          </p>
          <p style={{ marginTop: "0.75rem" }}>
            <Link to="/resume-analyzer">Open Resume Intelligence Agent →</Link>
          </p>
        </header>

        <section className="interview-card" aria-label="Interview plan details">
          <div className="interview-input-group">
            <section className="job-panel" aria-labelledby="job-description-title">
              <div className="panel-heading">
                <h2 id="job-description-title">
                  <span className="heading-icon" aria-hidden="true">▣</span>
                  Target Job Details
                </h2>
                <span className="badge badge-required">Required</span>
              </div>
              <p className="job-input-help" id="job-input-help">
                Paste the job description or use a public HTTPS link to the job posting.
                If the posting cannot be read, paste its description instead.
              </p>
              <div className="job-input-modes" role="group" aria-label="Job details input method">
                <button
                  type="button"
                  aria-pressed={jobInputMode === "description"}
                  onClick={() => setJobInputMode("description")}
                >
                  Paste description
                </button>
                <button
                  type="button"
                  aria-pressed={jobInputMode === "link"}
                  onClick={() => setJobInputMode("link")}
                >
                  Use job link
                </button>
              </div>
              {jobInputMode === "description" ? (
                <>
                  <label className="visually-hidden" htmlFor="jobDescription">
                    Target Job Description
                  </label>
                  <textarea
                    onChange={(e) => setJobDescription(e.target.value)}
                    className="job-description"
                    name="jobDescription"
                    id="jobDescription"
                    maxLength={12000}
                    aria-describedby="job-input-help"
                    placeholder="Paste the full job description here..."
                  />
                </>
              ) : (
                <>
                  <label className="visually-hidden" htmlFor="jobUrl">
                    Public HTTPS job posting link
                  </label>
                  <input
                    className="job-link"
                    type="url"
                    name="jobUrl"
                    id="jobUrl"
                    value={jobUrl}
                    onChange={(event) => setJobUrl(event.target.value)}
                    aria-describedby="job-input-help"
                    placeholder="https://company.com/careers/job-posting"
                  />
                </>
              )}
            </section>

            <section className="profile-panel" aria-labelledby="profile-title">
              <div className="panel-heading">
                <h2 id="profile-title">
                  <span className="heading-icon" aria-hidden="true">♙</span>
                  Your Profile
                </h2>
              </div>

              <div className="profile-field">
                <div className="field-heading">
                  <label htmlFor="resume">Upload Resume</label>
                  <span className="badge badge-best">Best results</span>
                </div>
                <input
                  ref={resumeInputRef}
                  className="file-input"
                  type="file"
                  name="resume"
                  id="resume"
                  accept=".pdf,application/pdf"
                  onChange={(event) => setResumeName(event.target.files?.[0]?.name ?? "")}
                />
                <label
                  className={`upload-zone${resumeName ? " has-file" : ""}`}
                  htmlFor="resume"
                >
                  <span className="upload-icon" aria-hidden="true">
                    {resumeName ? "✓" : "⇧"}
                  </span>
                  <span className="upload-title">
                    {resumeName || "Click to upload a resume"}
                  </span>
                  <span className="upload-help">
                    {resumeName ? "Resume selected · click to replace" : "PDF only · Maximum size 3 MB"}
                  </span>
                </label>
              </div>

              <div className="or-divider"><span>OR</span></div>

              <div className="profile-field">
                <h3 className="skills-heading">Your Skills</h3>
                {user?.skills?.length ? (
                  <ul className="skill-chips">
                    {user.skills.map((skill) => (
                      <li className="skill-chip" key={skill}>{skill}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="skills-empty">Upload a resume to add its skills to your profile.</p>
                )}
              </div>

              <div className="profile-field self-description-field">
                <label htmlFor="selfDescription">Quick Self-Description</label>
                <textarea
                  onChange={(e) => setSelfDescription(e.target.value)}
                  className="self-description"
                  name="selfDescription"
                  id="selfDescription"
                  placeholder="Briefly describe your experience, key skills, and years of experience if you don't have a resume handy... or add newly learned skills to your profile."
                />
              </div>

              <p className="info-note">
                <span aria-hidden="true">i</span>
                Either a resume or a self-description is required to generate a
                personalized plan.
              </p>
            </section>
          </div>

          <footer className="card-footer">
            <p>AI-powered interview strategy generation</p>
            <button onClick = {handleGenerateReport} className="button primary-button generate-button" type="button">
              <span aria-hidden="true">✦</span>
              Generate My Interview Strategy
            </button>
          </footer>
          {submitError && <p className="submit-error" role="alert">{submitError}</p>}
        </section>

          {
            reports.length > 0 && (
              <div className="previous-reports">
                <h3>Previous Interview Plans</h3>
                <ul>
                  {reports.map((report) => (
                    <li key={report._id}>
                      <a href={`/interview/${report._id}`}>
                        {new Date(report.createdAt).toLocaleString()}
                      </a>
                      <p
                        className={`match-score ${
                          report.matchScore >= 80
                            ? "score--high"
                            : report.matchScore >= 60
                              ? "score--mid"
                              : "score--low"
                        }`}
                      >
                        Match Score: {report.matchScore ?? 0}%
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )
          }

        <footer className="home-footer">
          <span>Prepare with confidence.</span>
        </footer>
      </div>
    </main>
  );
};

export default Home;
