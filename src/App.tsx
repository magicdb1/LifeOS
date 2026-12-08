import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SCROLL_ID } from './lib/scroll';
import { TabBar } from './components/TabBar';
import { Toaster } from './components/Toaster';
import { DialogHost } from './components/DialogHost';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageSkeleton } from './components/ui';
import { applyTheme, useSettings } from './lib/hooks';
import Today from './pages/Today';

// Pages load on first use (Today is the start page): a smaller first download, and the
// chart library only loads with a subject. The service worker still caches them all for offline.
const Habits = lazy(() => import('./pages/Habits'));
const HabitDetail = lazy(() => import('./pages/HabitDetail'));
const Todos = lazy(() => import('./pages/Todos'));
const Lehre = lazy(() => import('./pages/Lehre'));
const SubjectDetail = lazy(() => import('./pages/SubjectDetail'));
const Import = lazy(() => import('./pages/Import'));
const Review = lazy(() => import('./pages/Review'));
const Settings = lazy(() => import('./pages/Settings'));
const Profile = lazy(() => import('./pages/Profile'));
const Shop = lazy(() => import('./pages/Shop'));
const Recap = lazy(() => import('./pages/Recap'));

// The page scrolls inside <main>, not the window: start each page at the top
function ScrollReset() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.getElementById(SCROLL_ID)?.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

export default function App() {
  const { theme, accentTheme } = useSettings();
  useEffect(() => {
    applyTheme(theme, accentTheme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const h = () => applyTheme(theme, accentTheme);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [theme, accentTheme]);

  // A tapped reminder asks the open app to show a page (see public/push-handler.js)
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'open' && typeof e.data.hash === 'string') window.location.hash = e.data.hash;
    };
    sw.addEventListener('message', onMsg);
    return () => sw.removeEventListener('message', onMsg);
  }, []);

  return (
    <HashRouter>
      <ScrollReset />
      <main id={SCROLL_ID} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
      <ErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/habits" element={<Habits />} />
        <Route path="/habits/:id" element={<HabitDetail />} />
        <Route path="/todos" element={<Todos />} />
        <Route path="/log/*" element={<Navigate to="/todos?tab=ideen" replace />} />
        <Route path="/lehre" element={<Lehre />} />
        <Route path="/lehre/fach/:id" element={<SubjectDetail />} />
        <Route path="/lehre/import" element={<Import />} />
        <Route path="/review" element={<Review />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/profil" element={<Profile />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/recap" element={<Recap />} />
        <Route path="/erfolge" element={<Navigate to="/profil" replace />} />
      </Routes>
      </Suspense>
      </ErrorBoundary>
      </main>
      <TabBar />
      <Toaster />
      <DialogHost />
    </HashRouter>
  );
}
