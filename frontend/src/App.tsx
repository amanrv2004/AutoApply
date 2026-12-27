import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { NewApplicationPage } from '@/pages/NewApplicationPage';
import { AnalysisPage } from '@/pages/AnalysisPage';
import { EmailPreviewPage } from '@/pages/EmailPreviewPage';
import { ApplicationsPage } from '@/pages/ApplicationsPage';
import { ApplicationDetailPage } from '@/pages/ApplicationDetailPage';
import { ResumesPage } from '@/pages/ResumesPage';
import { TemplatesPage } from '@/pages/TemplatesPage';
import { RepliesPage } from '@/pages/RepliesPage';
import { GroupsPage } from '@/pages/GroupsPage';
import { GmailSettingsPage } from '@/pages/GmailSettingsPage';
import { ProfilePage, SettingsPage } from '@/pages/ProfileSettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public pages */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              {/* Protected dashboard routes */}
              <Route
                element={
                  <ProtectedRoute>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/new-application" element={<NewApplicationPage />} />
                <Route path="/applications" element={<ApplicationsPage />} />
                <Route path="/applications/:id" element={<ApplicationDetailPage />} />
                <Route path="/applications/:id/analysis" element={<AnalysisPage />} />
                <Route path="/applications/:id/preview" element={<EmailPreviewPage />} />
                <Route path="/replies" element={<RepliesPage />} />
                <Route path="/groups" element={<GroupsPage />} />
                <Route path="/resumes" element={<ResumesPage />} />
                <Route path="/templates" element={<TemplatesPage />} />
                <Route path="/gmail" element={<GmailSettingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
          <Toaster position="top-right" richColors closeButton />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
