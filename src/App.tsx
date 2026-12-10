import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { useUIStore, useAuthStore, useNotificationStore } from '@/store';
import { supabase } from '@/lib/supabase';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { JobsPage } from '@/pages/JobsPage';
import { ApplicationsPage } from '@/pages/ApplicationsPage';
import { CorpusPage } from '@/pages/CorpusPage';
import { ResumesPage } from '@/pages/ResumesPage';
import { CoverLettersPage } from '@/pages/CoverLettersPage';
import { CopilotPage } from '@/pages/CopilotPage';
import { KnowledgeBasePage } from '@/pages/KnowledgeBasePage';
import { ExecutionsPage } from '@/pages/ExecutionsPage';
import { ExecutionDetailPage } from '@/pages/ExecutionDetailPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { IntegrationsPage } from '@/pages/IntegrationsPage';
import { SetupPage } from '@/pages/SetupPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { AppLoader } from '@/components/motion';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { classifyOAuthReturn } from '@/utils/auth-return';
import { shouldClearAuthUser } from '@/utils/auth-session';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, refetchOnWindowFocus: false, retry: 1 } },
});

/** OAuth returns to `/` so static hosts without SPA rewrites still load index.html. */
function OAuthReturnRedirect() {
  const location = useLocation();
  const decision = classifyOAuthReturn(location.pathname, location.search, location.hash);
  // Drive connect returns to `/` on purpose (static hosts). Sign-in failures use the
  // same `error` query, plus `error_code`, and must stay on the login page.
  if (decision.kind === 'drive' && location.pathname !== '/integrations') {
    return <Navigate to={`/integrations?${decision.search}`} replace />;
  }
  if (decision.kind === 'auth-error' && location.pathname !== '/auth') {
    return <Navigate to={`/auth?${decision.search}`} replace />;
  }
  return null;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuthStore();
  if (initializing) {
    return <AppLoader />;
  }
  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function App() {
  const theme = useUIStore((s) => s.theme);
  const { initializing, setInitializing, setUser, refresh } = useAuthStore();
  const loadNotifications = useNotificationStore((s) => s.load);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && mounted) {
          await refresh();
          await loadNotifications();
        }
      } catch { /* ignore */ }
      if (mounted) setInitializing(false);
    };
    init();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Profile queries take the auth lock. Run them after this callback returns.
      setTimeout(() => {
        if (!mounted) return;
        if (session?.user) {
          void refresh();
          void loadNotifications();
          return;
        }
        if (shouldClearAuthUser(event, false)) setUser(null);
      }, 0);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <BrowserRouter>
          <OAuthReturnRedirect />
          {/* Outer net: catches crashes in AuthPage and in AppLayout's own chrome,
              which sit outside the per-route boundary inside AppLayout's <main>. */}
          <ErrorBoundary>
            <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/jobs" element={<JobsPage />} />
              <Route path="/applications" element={<ApplicationsPage />} />
              <Route path="/corpus" element={<CorpusPage />} />
              <Route path="/resumes" element={<ResumesPage />} />
              <Route path="/cover-letters" element={<CoverLettersPage />} />
              <Route path="/copilot" element={<CopilotPage />} />
              <Route path="/knowledge" element={<KnowledgeBasePage />} />
              <Route path="/executions" element={<ExecutionsPage />} />
              <Route path="/executions/:runId" element={<ExecutionDetailPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/integrations" element={<IntegrationsPage />} />
              <Route path="/setup" element={<SetupPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
            </Routes>
          </ErrorBoundary>
        </BrowserRouter>
        <Toaster richColors position="bottom-right" />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
