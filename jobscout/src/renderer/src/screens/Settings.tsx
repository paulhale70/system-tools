import { useEffect, useState } from 'react';
import type { FileResult } from '@shared/api';
import type { SearchProfile } from '@shared/schemas';
import type { AppInfo, SecretName } from '@shared/types';
import { TagInput } from '../components/TagInput';
import { plural } from '../format';
import { api, ask, useStore } from '../store';

const KEYS: { name: SecretName; label: string }[] = [
  { name: 'ADZUNA_APP_ID', label: 'Adzuna app ID' },
  { name: 'ADZUNA_APP_KEY', label: 'Adzuna app key' },
  { name: 'USAJOBS_API_KEY', label: 'USAJobs API key' },
  { name: 'USAJOBS_EMAIL', label: 'USAJobs email' },
];
const PROFILE: { key: keyof SearchProfile; label: string; hint?: string }[] = [
  { key: 'keywords', label: 'Keywords' },
  { key: 'locations', label: 'Locations' },
  { key: 'mustHave', label: 'Must-have terms', hint: 'Listings missing any of these are hidden.' },
  {
    key: 'niceToHave',
    label: 'Nice-to-have terms',
    hint: 'Shown on each listing. They do not change the score.',
  },
  {
    key: 'exclude',
    label: 'Exclude terms',
    hint: 'Listings with any of these are hidden, and online searches skip them.',
  },
];

export function Settings() {
  return (
    <div className="settings">
      <div className="col">
        <Profile />
        <Daily />
        <Automation />
      </div>
      <div className="col">
        <ApiKeys />
        <Appearance />
        <Data />
      </div>
    </div>
  );
}

function Profile() {
  const { settings, saveSettings } = useStore();
  if (!settings) return null;
  const { profile } = settings;
  return (
    <section>
      <h2>Search profile</h2>
      <p className="note">The filters Search starts with. Changes save as you make them.</p>
      {PROFILE.map(({ key, label, hint }) => (
        <TagInput
          key={key}
          label={label}
          {...(hint && { hint })}
          values={profile[key]}
          onChange={(values) => void saveSettings({ profile: { ...profile, [key]: values } })}
        />
      ))}
    </section>
  );
}

function Daily() {
  const { settings, saveSettings, chooseDailyFolder, attempt } = useStore();
  const [folder, setFolder] = useState('');
  const [time, setTime] = useState(settings?.dailyTime ?? '');
  const custom = settings?.dailyFolder;
  useEffect(() => {
    void attempt(async () => setFolder((await ask(api.daily.status())).folder));
  }, [custom, attempt]);
  if (!settings) return null;
  // Saved on leaving the field: while you type, it passes through times you did not mean.
  const commit = () => {
    if (!time) setTime(settings.dailyTime);
    else if (time !== settings.dailyTime) void saveSettings({ dailyTime: time });
  };
  return (
    <section>
      <h2>Daily run</h2>
      <p className="note">
        Once a day, JobScout runs your saved searches and writes the new listings to a CSV file. If it was
        closed at the set time, it catches up when you open it. To run with JobScout closed, see
        docs/DAILY_RUN.md.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.dailyRun}
          onChange={(e) => void saveSettings({ dailyRun: e.target.checked })}
        />
        Do the daily run while JobScout is open
      </label>
      <label className="inline spread">
        Time of the daily run
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
      </label>
      <h3>Folder for the CSV files</h3>
      <p className="path">{folder}</p>
      <div className="bar">
        <button onClick={() => void chooseDailyFolder('choose')}>Choose folder…</button>
        {custom && <button onClick={() => void chooseDailyFolder('default')}>Use the default folder</button>}
      </div>
    </section>
  );
}

function Automation() {
  const { settings, saveSettings } = useStore();
  if (!settings) return null;
  return (
    <section>
      <h2>Saved searches and notifications</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.autoRun}
          onChange={(e) => void saveSettings({ autoRun: e.target.checked })}
        />
        Also run saved searches every few hours while JobScout is open
      </label>
      <p className="note">
        Listings these runs find first are already known to the daily run, so they are not in its file.
      </p>
      <WholeNumber
        label="Hours between runs"
        min={1}
        max={168}
        value={settings.autoRunHours}
        onChange={(autoRunHours) => void saveSettings({ autoRunHours })}
      />
      <WholeNumber
        label="Notify me about new listings that score at least"
        min={0}
        max={100}
        value={settings.notifyThreshold}
        onChange={(notifyThreshold) => void saveSettings({ notifyThreshold })}
      />
    </section>
  );
}

interface NumberProps {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (n: number) => void;
}
/** Saves when you leave the field, so a half-typed number is never stored. */
function WholeNumber({ label, min, max, value, onChange }: NumberProps) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const n = text.trim() === '' ? value : Math.min(max, Math.max(min, Math.round(Number(text))));
    setText(String(n));
    if (n !== value) onChange(n);
  };
  return (
    <label className="inline spread">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
}

function ApiKeys() {
  const { attempt, say } = useStore();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [values, setValues] = useState<Partial<Record<SecretName, string>>>({});
  useEffect(() => {
    void attempt(async () => setInfo(await ask(api.app.info())));
  }, [attempt]);
  if (!info) return null;
  const fromEnv = Object.values(info.secrets).includes('env');

  return (
    <section>
      <h2>API keys</h2>
      <p className="note">
        Free keys: developer.adzuna.com and developer.usajobs.gov. Saved keys are encrypted by your operating
        system and are never shown again or exported.
      </p>
      {!info.keychainAvailable && (
        <p className="lwarn">
          This computer has no keychain JobScout can use. Put your keys in a .env file instead.
        </p>
      )}
      {KEYS.map(({ name, label }) => {
        const status = info.secrets[name];
        const value = values[name] ?? '';
        return (
          <form
            key={name}
            className="key"
            onSubmit={(e) => {
              e.preventDefault();
              void attempt(async () => {
                setInfo(await ask(api.secrets.set({ name, value })));
                setValues((v) => ({ ...v, [name]: '' }));
                say(`${label} saved.`);
              });
            }}
          >
            <label htmlFor={name}>
              {label}{' '}
              <span className={status === 'missing' ? 'badge' : 'badge st-applied'}>
                {{ keychain: 'Saved', env: 'From .env', missing: 'Not set' }[status]}
              </span>
            </label>
            <div className="addrow">
              <input
                id={name}
                type="password"
                autoComplete="off"
                placeholder={status === 'missing' ? 'Paste it here' : 'Paste a new one to replace it'}
                disabled={!info.keychainAvailable}
                value={value}
                onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
              />
              <button className="small" type="submit" disabled={!value.trim()} aria-label={`Save ${label}`}>
                Save
              </button>
              {status === 'keychain' && (
                <button
                  className="small"
                  type="button"
                  aria-label={`Remove ${label}`}
                  onClick={() => void attempt(async () => setInfo(await ask(api.secrets.clear({ name }))))}
                >
                  Remove
                </button>
              )}
            </div>
          </form>
        );
      })}
      {fromEnv && info.keychainAvailable && (
        <button
          onClick={() =>
            void attempt(async () => {
              setInfo(await ask(api.secrets.importEnv()));
              say('Copied to the keychain. You can delete the .env file now.');
            })
          }
        >
          Copy the .env keys to the keychain
        </button>
      )}
    </section>
  );
}

function Appearance() {
  const { settings, saveSettings } = useStore();
  if (!settings) return null;
  return (
    <section>
      <h2>Appearance and keyboard</h2>
      <fieldset>
        <legend>Theme</legend>
        <div className="bar">
          {(['system', 'light', 'dark'] as const).map((theme) => (
            <label className="check" key={theme}>
              <input
                type="radio"
                name="theme"
                checked={settings.theme === theme}
                onChange={() => void saveSettings({ theme })}
              />
              {{ system: 'Same as system', light: 'Light', dark: 'Dark' }[theme]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.shortcuts}
          onChange={(e) => void saveSettings({ shortcuts: e.target.checked })}
        />
        Single-key shortcuts
      </label>
      <dl className="keys">
        {(
          [
            ['/', 'Go to the keyword box'],
            ['j', 'Next result'],
            ['k', 'Previous result'],
            ['s', 'Save the open listing'],
            ['a', 'Mark it applied'],
            ['n', 'Add a note to it'],
          ] as const
        ).map(([key, what]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Data() {
  const { attempt, say, changed, loadResumes } = useStore();
  const file = (run: () => ReturnType<typeof api.data.exportCsv>, done: (r: FileResult) => string) =>
    void attempt(async () => {
      const result = await ask(run());
      if (result.path === null) return;
      say(done(result));
      changed();
    });
  const exported = (r: FileResult) => `Exported ${plural(r.count, 'listing')} to ${r.path}`;
  return (
    <section>
      <h2>Your data</h2>
      <h3>Export and import</h3>
      <p className="note">
        Listings you have saved, moved or written notes on. A JSON file can be imported again; importing never
        overwrites what you have. Neither file contains your resume or API keys.
      </p>
      <div className="bar">
        <button onClick={() => file(api.data.exportCsv, exported)}>Export CSV</button>
        <button onClick={() => file(api.data.exportJson, exported)}>Export JSON</button>
        <button onClick={() => file(api.data.importJson, (r) => `Imported ${plural(r.count, 'listing')}.`)}>
          Import JSON
        </button>
      </div>
      <h3>Full backup</h3>
      <p className="note">
        A copy of the whole database, resumes included. API keys are kept elsewhere and are not in it.
      </p>
      <button onClick={() => file(api.data.backup, (r) => `Backed up to ${r.path}`)}>
        Back up to a file
      </button>
      <h3>Sample data</h3>
      <p className="note">
        Made-up listings for trying the app. Removing them leaves your own listings alone.
      </p>
      <div className="bar">
        <button
          onClick={() =>
            void attempt(async () => {
              const r = await ask(api.data.loadSample());
              await loadResumes();
              say(
                r.added > 0
                  ? `Added ${plural(r.added, 'sample listing')}.`
                  : 'The sample data is already loaded.',
              );
            })
          }
        >
          Load sample data
        </button>
        <button
          onClick={() => {
            if (!window.confirm('Remove the sample listings, with any notes you added to them?')) return;
            void attempt(async () => {
              const r = await ask(api.data.removeSample());
              await loadResumes();
              say(`Removed ${plural(r.removed, 'sample listing')}.`);
            });
          }}
        >
          Remove sample data
        </button>
      </div>
    </section>
  );
}
