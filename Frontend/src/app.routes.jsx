import { createBrowserRouter } from "react-router";
import Login from "./features/auth/pages/Login";
import Register from "./features/auth/pages/Register";
import Protected from "./features/auth/components/Protected";
import Home from "./features/interview/pages/Home";
import Interview from "./features/interview/pages/interview";
import ResumeIntelligence from "./features/resume-intelligence/pages/ResumeIntelligence";
import ProtectedRoute from "./components/ProtectedRoute";
import { RootLayout, RootRoute } from "./components/RootLayout";
import OnboardingPage from "./features/onboarding/pages/OnboardingPage";
import DashboardPage from "./features/dashboard/pages/DashboardPage";
import JobsPage from "./features/jobs/pages/JobsPage";
import MyResumesPage from "./features/resumes/pages/MyResumesPage";
import AppliedJobsPage from "./features/applications/pages/AppliedJobsPage";
import ApplicationReviewPage from "./features/applications/pages/ApplicationReviewPage";
import WorkflowListPage from "./features/workflow/pages/WorkflowListPage";
import WorkflowDetailPage from "./features/workflow/pages/WorkflowDetailPage";

export const router = createBrowserRouter([
    {
        element: <RootLayout />,
        children: [
            {
                path: "/login",
                element: <Login />
            },
            {
                path: "/register",
                element: <Register />
            },
            {
                path: "/signup",
                element: <Register />
            },
            {
                path: "/",
                element: <RootRoute />
            },
            {
                path: "/onboarding",
                element: <ProtectedRoute><OnboardingPage /></ProtectedRoute>
            },
            {
                path: "/dashboard",
                element: <ProtectedRoute requireProfile><DashboardPage /></ProtectedRoute>
            },
            {
                path: "/jobs",
                element: <ProtectedRoute requireProfile><JobsPage /></ProtectedRoute>
            },
            {
                path: "/resumes",
                element: <ProtectedRoute requireProfile><MyResumesPage /></ProtectedRoute>
            },
            {
                path: "/applications",
                element: <ProtectedRoute requireProfile><AppliedJobsPage /></ProtectedRoute>
            },
            {
                path: "/applications/:jobId",
                element: <ProtectedRoute requireProfile><ApplicationReviewPage /></ProtectedRoute>
            },
            {
                path: "/workflow",
                element: <ProtectedRoute requireProfile><WorkflowListPage /></ProtectedRoute>
            },
            {
                path: "/workflow/:threadId",
                element: <ProtectedRoute requireProfile><WorkflowDetailPage /></ProtectedRoute>
            },
            {
                path: "/interview",
                element: <Protected><Home /></Protected>
            },
            {
                path: "/interview/:interviewId",
                element: <Protected><Interview /></Protected>
            },
            {
                path: "/resume-analyzer",
                element: <Protected><ResumeIntelligence /></Protected>
            }
        ]
    }
])