import axios from 'axios';

const api = axios.create({
  baseURL: "http://localhost:3000",
  withCredentials: true,
});

/**
 * @description Generate an interview report from a pasted job description or job posting link.
 */

export const generateInterviewReport = async ({jobDescription, jobUrl, selfDescription, resumeFile}) => {

    const formData = new FormData();
    if (jobDescription) {
        formData.append("jobDescription", jobDescription);
    }
    if (jobUrl) {
        formData.append("jobUrl", jobUrl);
    }
    formData.append("selfDescription", selfDescription);
    if (resumeFile) {
        formData.append("resume", resumeFile);
    }

    const response = await api.post("/api/interview", formData, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    });

    return response.data;

}

/**
 * @description Service to get the interview report by interview ID.
 */

export const getInterviewReportById = async (interviewId) => {
    const response = await api.get(`/api/interview/report/${interviewId}`);
    return response.data;
}

/**
 * @description Service to get all interview reports of the logged in user.
 */

export const getAllInterviewReports = async () => {
    const response = await api.get("/api/interview/reports");
    return response.data;
}

export const generateResumePdf = async (interviewReportId) => {
    const response = await api.post(
        `/api/interview/resume/pdf/${interviewReportId}`,
        null,
        { responseType: "blob" }
    );
    return response.data;
}