import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/layout/Layout";
import {
  AuthGate,
  RequireMentor,
  RequireMentorOrSuperAdmin,
  RequirePermission,
  RequireStaffOrMentor,
} from "./components/auth/AuthGate";
import { AuthProvider } from "./contexts/AuthContext";
import Dashboard from "./pages/Dashboard";
import IdpTable from "./pages/IdpTable";
import IdpForm from "./pages/IdpForm";
import LogSystem from "./pages/Admin/LogSystem";
import User from "./pages/Admin/User";
import UserActivities from "./pages/Admin/UserActivities";
import MyMentees from "./pages/Admin/MyMentees";
import MonthlyMentoring from "./pages/Admin/MonthlyMentoring";
import IdpRequests from "./pages/Admin/IdpRequests";
import DataTransfer from "./pages/Admin/DataTransfer";
import AdminAnalytics from "./pages/Admin/AdminAnalytics";
import { Toaster } from "react-hot-toast";
import { appBasePath } from "./lib/api";

export default function App() {
  return (
    <BrowserRouter basename={appBasePath || undefined}>
      <AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4_000,
            style: {
              border: "1px solid #e7e5e4",
              borderRadius: "12px",
              color: "#1c1917",
              background: "#ffffff",
              boxShadow: "0 12px 32px rgba(46, 7, 21, 0.12)",
            },
            success: {
              iconTheme: { primary: "#751735", secondary: "#ffffff" },
            },
            error: {
              iconTheme: { primary: "#b91c1c", secondary: "#ffffff" },
            },
          }}
        />
        <AuthGate>
          <Layout>
            <Routes>
              <Route
                path="/requests"
                element={
                  <RequirePermission permission="idp.read">
                    <IdpRequests />
                  </RequirePermission>
                }
              />
              <Route
                path="/"
                element={
                  <RequirePermission permission="dashboard.read">
                    <Dashboard />
                  </RequirePermission>
                }
              />
              <Route
                path="/history"
                element={
                  <RequirePermission permission="idp.read">
                    <IdpTable />
                  </RequirePermission>
                }
              />
              <Route
                path="/history/input"
                element={
                  <RequirePermission permission="idp.create">
                    <IdpForm />
                  </RequirePermission>
                }
              />
              <Route
                path="/history/input/:id"
                element={
                  <RequirePermission permission="idp.read">
                    <IdpForm />
                  </RequirePermission>
                }
              />
              <Route
                path="/history/input/:id/edit"
                element={
                  <RequirePermission permission="idp.update">
                    <IdpForm />
                  </RequirePermission>
                }
              />
              <Route
                path="/staff"
                element={
                  <RequirePermission permission="staff.read">
                    <User />
                  </RequirePermission>
                }
              />
              <Route
                path="/staff/activities"
                element={
                  <RequireStaffOrMentor>
                    <UserActivities />
                  </RequireStaffOrMentor>
                }
              />
              <Route
                path="/staff/activities/:id"
                element={
                  <RequireStaffOrMentor>
                    <UserActivities />
                  </RequireStaffOrMentor>
                }
              />
              <Route
                path="/mentees"
                element={
                  <RequireMentor>
                    <MyMentees />
                  </RequireMentor>
                }
              />
              <Route
                path="/mentoring-checkins"
                element={
                  <RequireMentorOrSuperAdmin>
                    <MonthlyMentoring />
                  </RequireMentorOrSuperAdmin>
                }
              />
              <Route
                path="/mentor-analytics"
                element={
                  <RequireMentor>
                    <AdminAnalytics key="mentor" mentor />
                  </RequireMentor>
                }
              />
              <Route
                path="/analytics"
                element={
                  <RequirePermission permission="staff.read">
                    <AdminAnalytics key="staff" />
                  </RequirePermission>
                }
              />
              <Route
                path="/data-transfer"
                element={
                  <RequirePermission permission="staff.read">
                    <DataTransfer />
                  </RequirePermission>
                }
              />
              <Route
                path="/logs"
                element={
                  <RequirePermission permission="audit.read">
                    <LogSystem />
                  </RequirePermission>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </AuthGate>
      </AuthProvider>
    </BrowserRouter>
  );
}
