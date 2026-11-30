import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { releaseSteps } from './support/dbReleaseSteps.js';

test('the database release provisions onboarding additively before serving the API', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(scripts['db:release'], 'node scripts/db-release.mjs');
  assert.equal(scripts.prestart, 'node scripts/db-release.mjs --check');
  assert.ok(releaseSteps.includes('ensure-onboarding-schema.js'));
});
