/**
 * Opens JobScout from this folder: installs and builds first when something changed, then starts the app and leaves.
 * Double-click JobScout.cmd on Windows, or run `npm run launch` anywhere. Unlike `npm run dev`, it uses your real data.
 *
 * `npm run daily` comes here too, with `daily`: that does the daily run with no window, waits for it, and passes on its
 * exit code. See docs/DAILY_RUN.md.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const at = (...parts) => join(root, ...parts);

const PACKAGES = ['package.json', 'package-lock.json'];
const SOURCES = [...PACKAGES, 'electron.vite.config.mts', 'tsconfig.json', 'src', 'fixtures'];
const INSTALLED = at('node_modules', '.jobscout-installed');
const BUILT = at('out', '.jobscout-built');
const LOG = at('out', 'launch.log');

function filesIn(path) {
  try {
    return readdirSync(path, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .flatMap((entry) => (entry.isDirectory() ? filesIn(join(path, entry.name)) : [join(path, entry.name)]));
  } catch (error) {
    if (error.code === 'ENOTDIR') return [path];
    throw error;
  }
}

/** Contents rather than dates, so that updates, deletions and switching branches are all noticed. */
function fingerprint(paths) {
  const hash = createHash('sha256').update(`${process.platform} ${process.arch}`);
  for (const file of paths.flatMap((path) => filesIn(at(path))))
    hash.update(`\0${relative(root, file)}\0`).update(readFileSync(file));
  return hash.digest('hex');
}

function isCurrent(stamp, paths) {
  try {
    return readFileSync(stamp, 'utf8') === fingerprint(paths);
  } catch {
    return false;
  }
}

function run(command, args, options, problem) {
  const { status, error } = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (error || status !== 0) throw new Error(problem);
}

function prepare() {
  if (!isCurrent(INSTALLED, PACKAGES)) {
    console.log('Installing what JobScout needs. The first time takes a few minutes.\n');
    // npm is a script on Windows, which only a shell can start.
    run(
      'npm install --no-audit --no-fund',
      [],
      { shell: true },
      'The install failed. If JobScout is open, close it. Check your internet connection, then try again.',
    );
    // npm may tidy the lock file, so the fingerprint is taken afterwards.
    writeFileSync(INSTALLED, fingerprint(PACKAGES));
  }
  if (!isCurrent(BUILT, SOURCES)) {
    console.log('\nBuilding JobScout...\n');
    const tool = at('node_modules', 'electron-vite', 'bin', 'electron-vite.js');
    run(process.execPath, [tool, 'build'], {}, 'The build failed. The messages above say why.');
    writeFileSync(BUILT, fingerprint(SOURCES));
  }
}

function environment() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  return env;
}

function daily(options) {
  // cron has no display, and Chromium will not start without one unless told to do without.
  const noDisplay = process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
  const args = [
    ...(noDisplay ? ['--ozone-platform=headless', '--disable-gpu'] : []),
    ...options,
    root,
    'daily',
    '--real-data',
  ];
  const { status, error } = spawnSync(require('electron'), args, {
    cwd: root,
    env: environment(),
    stdio: 'inherit',
  });
  if (error) throw new Error(`JobScout could not be started, or was blocked: ${error.message}`);
  process.exitCode = status ?? 1;
}

/** Starts the app on its own, and stays just long enough to report one that fails at once. */
function start() {
  mkdirSync(dirname(LOG), { recursive: true });
  const log = openSync(LOG, 'w');
  const child = spawn(require('electron'), [...process.argv.slice(2), root, '--real-data'], {
    cwd: root,
    env: environment(),
    detached: true,
    stdio: ['ignore', log, log],
  });
  closeSync(log);
  return new Promise((resolve, reject) => {
    const settled = setTimeout(() => {
      child.unref();
      resolve();
    }, 2500);
    child.on('error', (error) => {
      clearTimeout(settled);
      reject(new Error(`JobScout could not be started, or was blocked: ${error.message}`));
    });
    child.on('exit', (code) => {
      clearTimeout(settled);
      // An already open JobScout comes to the front and the second copy leaves with 0.
      if (code === 0) resolve();
      else reject(new Error(`JobScout closed at once.\n${readFileSync(LOG, 'utf8').trim().slice(-1500)}`));
    });
  });
}

try {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12))
    throw new Error(
      `JobScout needs Node.js 22.12 or later, and this is ${process.versions.node}. Get it from https://nodejs.org`,
    );
  prepare();
  const options = process.argv.slice(2);
  if (options[0] === 'daily') daily(options.slice(1));
  else {
    console.log('Starting JobScout...');
    await start();
  }
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
