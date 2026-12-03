import { LoginView } from './components/LoginView';
import { WorkspaceShell } from './components/WorkspaceShell';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';

function AppGate() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
        Initializing KM100 workspace…
      </div>
    );
  }

  return user ? <WorkspaceShell user={user} /> : <LoginView />;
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
