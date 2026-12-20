import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const { scripts } = JSON.parse(
  fs.readFileSync(new URL('package.json', root), 'utf8')
);

// The backend file each script runs, as written in package.json. Test runs
// (node --test) aren't included.
const targets = Object.entries(scripts).flatMap(([name, command]) =>
  [...command.matchAll(/\bnode(?:mon)? (backend\/\S+)/g)].map((match) => ({
    name,
    file: match[1],
  }))
);

describe('package.json scripts', () => {
  it('finds the scripts that run a backend file', () => {
    const names = targets.map((target) => target.name);
    for (const name of [
      'start',
      'data:import',
      'data:destroy',
      'data:lowercase-emails',
    ]) {
      assert.ok(names.includes(name), `${name} runs no backend file`);
    }
  });

  // Node.js also runs "backend/seeder", but seeder.js only starts when the path
  // it was run with is exactly its own. Without the extension it did nothing,
  // and exited without an error.
  for (const { name, file } of targets) {
    it(`${name} gives the full file name of ${file}`, () => {
      assert.ok(
        fs.statSync(new URL(file, root), { throwIfNoEntry: false })?.isFile(),
        `${file} isn't a file: is the extension missing?`
      );
    });
  }
});
