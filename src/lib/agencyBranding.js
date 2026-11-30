const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function readAgencyBranding(value) {
  const branding = {};
  if (typeof value?.accentColor === 'string' && HEX_COLOR.test(value.accentColor)) branding.accentColor = value.accentColor.toUpperCase();
  if (value?.logoUrl === '/api/agency-logo') branding.logoUrl = value.logoUrl;
  return Object.keys(branding).length ? branding : undefined;
}

// WCAG relative luminance. Choose the ink with the larger contrast on this solid color.
export function agencyAccentForeground(accentColor) {
  const [red, green, blue] = accentColor.slice(1).match(/../g).map(pair => {
    const channel = parseInt(pair, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#000000' : '#FFFFFF';
}

export function agencyBrandAttributes(agency) {
  const accentColor = agency?.branding?.accentColor;
  if (!accentColor) return {};
  return {
    'data-agency-accent': '',
    style: { '--agency-accent': accentColor, '--agency-on-accent': agencyAccentForeground(accentColor) }
  };
}
