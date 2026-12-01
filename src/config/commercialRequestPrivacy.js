import { FARO_DEMO_NAME, isFaroDemoProfile } from './agencyModules.js';
import { isAgencyInstallation } from './agencyProfile.js';

const shortText = (value, max) => typeof value === 'string' && value.trim().length > 0
  && value.length <= max && [...value].every(character => character >= ' ' && character !== '\u007f');

export function commercialRequestConfig(env = process.env) {
  if (isFaroDemoProfile(env)) return { available: true, policy: {
    demo: true, controller: FARO_DEMO_NAME, version: 'faro-practica-1',
    consentText: 'Entiendo que esta es una práctica y que debo usar únicamente datos inventados.'
  } };
  if (!isAgencyInstallation(env) && env.AGENCY_DISTRIBUTION !== 'true') return { available: true, policy: null };
  const controller = env.AGENCY_PRIVACY_CONTROLLER?.trim();
  const version = env.AGENCY_PRIVACY_POLICY_VERSION?.trim();
  const url = env.AGENCY_PRIVACY_POLICY_URL?.trim();
  if (!shortText(controller, 180) || !shortText(version, 100) || !shortText(url, 2048) || !/^https:\/\//i.test(url) || !URL.canParse(url)) {
    return { available: false };
  }
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) return { available: false };
  return { available: true, policy: {
    controller, version, url: parsed.href,
    consentText: `Autorizo a ${controller} a tratar mis datos personales para atender esta solicitud, preparar una propuesta y contactarme por los medios que he facilitado, según su política de privacidad.`
  } };
}
