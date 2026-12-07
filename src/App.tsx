import { useEffect } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { TabBar } from './components/TabBar';
import { applyTheme, useSettings } from './lib/hooks';
import Today from './pages/Today';
import Habits from './pages/Habits';
import HabitDetail from './pages/HabitDetail';
import Log from './pages/Log';
import ProjectDetail from './pages/ProjectDetail';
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

  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/habits" element={<Habits />} />
        <Route path="/habits/:id" element={<HabitDetail />} />
        <Route path="/log" element={<Log />} />
        <Route path="/log/project/:id" element={<ProjectDetail />} />
        <Route path="/lehre" element={<Lehre />} />
        <Route path="/lehre/fach/:id" element={<SubjectDetail />} />
        <Route path="/lehre/import" element={<Import />} />
        <Route path="/review" element={<Review />} />
        <Route path="/settings" element={<Settings />} />
      </Routes>
      <TabBar />
    </HashRouter>
  );
}
