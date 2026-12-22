import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useCRMStore } from './store/useCRMStore';
import { AppShell } from './components/AppShell';
import { CommandPalette } from './components/CommandPalette';
import { ToastHost } from './components/ui/ToastHost';
import { CallOutcomeModal } from './components/modals/CallOutcomeModal';
import { NewLeadModal } from './components/modals/NewLeadModal';
import { HomePage } from './pages/HomePage';
import { LeadsPage } from './pages/LeadsPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ReportsPage } from './pages/ReportsPage';
import { TeamPage } from './pages/TeamPage';
import { SettingsPage } from './pages/SettingsPage';
import { ActivatePage } from './pages/ActivatePage';

export default function App() {
  const { init, currentUser } = useCRMStore();
  const [newLeadOpen, setNewLeadOpen] = useState(false);

  useEffect(() => {
    init();
  }, [init]);

  if (!currentUser) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
        Loading Metal &amp; More CRM...
      </div>
    );
  }

  return (
    <HashRouter>
      <AppShell onNewLead={() => setNewLeadOpen(true)}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/leads" element={<LeadsPage />} />
          <Route path="/leads/:leadId" element={<LeadsPage />} />
          <Route path="/followups" element={<FollowUpsPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:projectId" element={<ProjectsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/activate" element={<ActivatePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>

      <CommandPalette onNewLead={() => setNewLeadOpen(true)} />
      <CallOutcomeModal />
      <NewLeadModal open={newLeadOpen} onClose={() => setNewLeadOpen(false)} />
      <ToastHost />
    </HashRouter>
  );
}
