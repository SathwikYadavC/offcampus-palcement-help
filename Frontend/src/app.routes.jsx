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
import ProfilePage from "./features/dashboard/pages/ProfilePage";
import JobsPage from "./features/jobs/pages/JobsPage";
import MyResumesPage from "./features/resumes/pages/MyResumesPage";
import ManualApplyPage from "./features/manual-apply/pages/ManualApplyPage";
import AppliedJobsPage from "./features/applications/pages/AppliedJobsPage";
import AdminWhatsappJobsPage from "./features/admin/pages/AdminWhatsappJobsPage";
import SuggestedJobsPage from "./features/jobs/pages/SuggestedJobsPage";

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
                path: "/profile",
                element: <ProtectedRoute requireProfile><ProfilePage /></ProtectedRoute>
            },
            {
                path: "/jobs",
                element: <ProtectedRoute requireProfile><JobsPage /></ProtectedRoute>
            },
            {
                path: "/apply/manual",
                element: <ProtectedRoute requireProfile><ManualApplyPage /></ProtectedRoute>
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
                path: "/suggested-jobs",
                element: <ProtectedRoute requireProfile><SuggestedJobsPage /></ProtectedRoute>
            },
            {
                path: "/admin/whatsapp-jobs",
                element: <ProtectedRoute requireAdmin><AdminWhatsappJobsPage /></ProtectedRoute>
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