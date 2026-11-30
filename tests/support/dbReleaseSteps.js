import { readFileSync } from 'node:fs';

export const releaseSteps = JSON.parse(
  readFileSync(new URL('../../scripts/db-releases/0001-legacy.json', import.meta.url), 'utf8')
);
