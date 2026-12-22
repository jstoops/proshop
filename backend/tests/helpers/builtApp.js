import fs from 'fs';
import os from 'os';
import path from 'path';

/**
 * Loads the app with a built frontend to serve, a page that says "proshop".
 * The app looks for the build in the folder it's started from, so it's loaded
 * from a temporary one: test files run at the same time, and would delete each
 * other's page from the project's own frontend/build, or a real build.
 *
 * Set the environment variables the app reads before calling it.
 *
 * @returns {Promise<{ app: import('express').Express, removeBuild: () => void }>}
 */
export async function loadBuiltApp() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'proshop-build-'));
  const buildDir = path.join(folder, 'frontend', 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  fs.writeFileSync(
    path.join(buildDir, 'index.html'),
    '<html><body>proshop</body></html>'
  );

  const startedFrom = process.cwd();
  process.chdir(folder);
  try {
    const { default: app } = await import('../../app.js');
    return {
      app,
      removeBuild: () => fs.rmSync(folder, { recursive: true, force: true }),
    };
  } finally {
    process.chdir(startedFrom);
  }
}
