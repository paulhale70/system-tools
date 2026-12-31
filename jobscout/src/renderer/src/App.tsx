import { useEffect } from 'react';
import { Dashboard } from './screens/Dashboard';
import { Resumes } from './screens/Resumes';
import { Search } from './screens/Search';
import { Settings } from './screens/Settings';
import { Tracker } from './screens/Tracker';
import { api, useStore, VIEWS, type View } from './store';
import { useShortcuts } from './useShortcuts';

const LABELS: Record<View, string> = {
  search: 'Search',
  tracker: 'Tracker',
  dashboard: 'Dashboard',
  resumes: 'Resumes',
  settings: 'Settings',
};
const SCREENS: Record<View, () => React.JSX.Element | null> = {
  search: Search,
  tracker: Tracker,
  dashboard: Dashboard,
  resumes: Resumes,
  settings: Settings,
};

export function App() {
  const { view, setView, settings, resumes, toast, dismiss } = useStore();
  useShortcuts();

  useEffect(() => {
    const { start, changed, select, say } = useStore.getState();
    void start();
    return api.onEvent((event) => {
      if (event.type === 'jobs-changed') changed();
      else if (event.type === 'message') say(event.text, event.bad);
      else {
        useStore.getState().setView('search');
        select(event.id);
      }
    });
  }, []);

  const current = resumes.find((r) => r.isDefault);
  const Screen = SCREENS[view];
  return (
    <>
      <header>
        <div className="top">
          <div>
            <h1>JobScout</h1>
            <p className="sub">Your job search, kept on this computer</p>
          </div>
          <button className="small resume" onClick={() => setView('resumes')}>
            <small>Scoring against</small>
            {current ? current.name : 'No resume yet'}
          </button>
        </div>
        <nav aria-label="Screens">
          {VIEWS.map((v) => (
            <button key={v} aria-current={v === view ? 'page' : undefined} onClick={() => setView(v)}>
              {LABELS[v]}
            </button>
          ))}
        </nav>
      </header>
      <main className={`view view-${view}`}>{settings && <Screen />}</main>
      <div className="toasts" role={toast?.bad ? 'alert' : 'status'}>
        {toast && (
          <div className={toast.bad ? 'toast bad' : 'toast'}>
            <span>{toast.text}</span>
            <button className="small" onClick={dismiss}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    </>
  );
}
