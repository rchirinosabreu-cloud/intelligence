import { LEGAL_ENTITY, ORIGINAL_CLIENT_OPERATORS } from '../../config/installation.js';

// In a single-agency installation the displayed operator follows its public name;
// the legacy operator column belongs to the original multi-operator directory.
export function installedClientOperator() {
  const name = process.env.AGENCY_NAME?.trim() || LEGAL_ENTITY.shortName;
  return !ORIGINAL_CLIENT_OPERATORS || name !== LEGAL_ENTITY.shortName ? name : null;
}

export function publicOperatorClient(client, operator = installedClientOperator()) {
  return client && operator ? { ...client, agency: operator } : client;
}
