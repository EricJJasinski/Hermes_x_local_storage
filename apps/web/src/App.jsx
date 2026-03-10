import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import styles from './App.module.css';
import useAuth from './hooks/useAuth';

const FocusPage = lazy(() => import('./pages/FocusPage/FocusPage'));

function RedirectToLatestProject() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [fallback, setFallback] = useState(false);
  const userId = session?.user?.id || null;

  useEffect(() => {
    if (!userId) {
      setFallback(true);
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const { fetchWritingProjects, createWritingProject } = await import('@hermes/api');

        const projects = await fetchWritingProjects();
        if (cancelled) return;

        if (projects.length > 0) {
          navigate(`/projects/${projects[0].id}`, { replace: true });
        } else {
          // First launch — create a starter project via the adapter
          const starterProject = await createWritingProject('My First Project', userId);
          if (cancelled) return;
          navigate(`/projects/${starterProject.id}`, { replace: true });
        }
      } catch (err) {
        console.error('[Hermes] RedirectToLatestProject failed:', err);
        if (!cancelled) setFallback(true);
      }
    })();

    return () => { cancelled = true; };
  }, [userId, navigate]);

  if (fallback) return <FocusPage />;
  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-base)' }}>
      <div style={{ maxWidth: 700, margin: '0 auto', padding: '120px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ width: '40%', height: 24, background: 'var(--bg-hover)', borderRadius: 4 }} />
        <div style={{ width: '80%', height: 14, background: 'var(--bg-hover)', borderRadius: 4 }} />
        <div style={{ width: '60%', height: 14, background: 'var(--bg-hover)', borderRadius: 4 }} />
      </div>
    </main>
  );
}

export default function App() {
  return (
    <div className={styles.app}>
      <Suspense fallback={
        <main style={{ minHeight: '100vh', background: 'var(--bg-base)' }}>
          <div style={{ maxWidth: 700, margin: '0 auto', padding: '120px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ width: '40%', height: 24, background: 'var(--bg-hover)', borderRadius: 4 }} />
            <div style={{ width: '80%', height: 14, background: 'var(--bg-hover)', borderRadius: 4 }} />
            <div style={{ width: '60%', height: 14, background: 'var(--bg-hover)', borderRadius: 4 }} />
          </div>
        </main>
      }>
        <Routes>
          <Route path="/" element={<RedirectToLatestProject />} />
          <Route path="/projects/:projectId" element={<FocusPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: 'var(--bg-elevated)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-subtle)',
            fontSize: 'var(--font-sm)',
          },
        }}
      />
    </div>
  );
}
