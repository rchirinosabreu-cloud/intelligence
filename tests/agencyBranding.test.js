import test from 'node:test';
import assert from 'node:assert/strict';
import { readPublicAgency } from '../src/lib/publicAgency.js';
import { agencyBrandAttributes } from '../src/lib/agencyBranding.js';

const config = { name: 'Estudio Faro', modules: ['clientes'], timeZone: 'America/Lima' };

test('solo se aceptan el logotipo servido por la instalación y un color hexadecimal completo', () => {
  const branding = { logoUrl: '/api/agency-logo', accentColor: '#fefefe' };
  assert.deepEqual(readPublicAgency({ ...config, branding }).branding, { ...branding, accentColor: '#FEFEFE' });
  for (const branding of [null, 'inválido', {}, { logoUrl: '//otra-marca.test/a' }, { logoUrl: '/api/agency-logo?x=2' }, { accentColor: 'red' }, { accentColor: '#12345678' }]) {
    assert.equal(readPublicAgency({ ...config, branding }).branding, undefined);
  }
  assert.deepEqual(readPublicAgency({ ...config, branding: { logoUrl: 'data:image/png;base64,abc', accentColor: '#123ADF' } }).branding, { accentColor: '#123ADF' });
  assert.deepEqual(agencyBrandAttributes(readPublicAgency(config)), {});
});

test('el texto de la acción elegida cumple WCAG AA con colores claros, oscuros y saturados', () => {
  for (const color of ['#FFFFFF', '#000000', '#FEFF00', '#22118A', '#777777', '#767676', '#00B82F', '#A8118C']) {
    const agency = readPublicAgency({ ...config, branding: { accentColor: color } });
    const { style } = agencyBrandAttributes(agency);
    assert.equal(style['--agency-accent'], color);
    const luminance = value => {
      const linear = value.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
        .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    };
    const [dark, light] = [luminance(color), luminance(style['--agency-on-accent'])].sort((a, b) => a - b);
    assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, color);
  }
});
