import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TabBar } from './components/TabBar';
import { Toaster } from './components/Toaster';
import { DialogHost } from './components/DialogHost';
import { applyTheme, useSettings } from './lib/hooks';
import Today from './pages/Today';
import Habits from './pages/Habits';
import HabitDetail from './pages/HabitDetail';
import Todos from './pages/Todos';
import Lehre from './pages/Lehre';
import SubjectDetail from './pages/SubjectDetail';
import Import from './pages/Import';
import Review from './pages/Review';
import Settings from './pages/Settings';

export default function App() {
  const { theme } = useSettings();
  useEffect(() => {
    applyTheme(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const h = () => applyTheme(theme);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [theme]);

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
      </Routes>
      <TabBar />
      <Toaster />
      <DialogHost />
    </HashRouter>
  );
}
