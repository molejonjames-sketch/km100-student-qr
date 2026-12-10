import { AccountStatusGate } from './components/AccountStatusGate';
import { LoginView } from './components/LoginView';
import { ResetPasswordView } from './components/ResetPasswordView';
import { WorkspaceShell } from './components/WorkspaceShell';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';

function AppGate() {
  const { user, loading, isPasswordRecovery } = useAuth();

  if (isPasswordRecovery) {
    return <ResetPasswordView />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
        Initializing KM100 workspace…
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  if (
    user.approval_status === 'rejected' ||
    (user.role === 'instructor' && user.approval_status !== 'approved')
  ) {
    return <AccountStatusGate user={user} />;
  }

  return <WorkspaceShell user={user} />;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
