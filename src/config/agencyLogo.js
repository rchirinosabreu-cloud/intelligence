// Node-only: the public profile exposes just the route, never a filesystem path.
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';

const maxBytes = 1024 * 1024;
const maxDimension = 2048;
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');
const mountedFile = new URL('../../branding/logo.png', import.meta.url);
let currentLogo = null;

export async function readLogoFile(file) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || !info.size || info.size > maxBytes) throw new Error('El logotipo debe ser un archivo PNG de hasta 1 MiB.');
    // Limit the read even if the input is concurrently replaced or appended.
    return await buffer(handle.createReadStream({ autoClose: false, end: maxBytes }));
  } finally {
    await handle.close();
  }
}

export async function normalizeAgencyPng(bytes) {
  if (bytes.length > maxBytes || !bytes.subarray(0, 8).equals(pngSignature) || !bytes.subarray(-12).equals(pngEnd)) {
    throw new Error('El logotipo debe ser un archivo PNG completo de hasta 1 MiB.');
  }
  const { default: sharp } = await import('sharp');
  let png;
  try {
    const image = sharp(bytes, { limitInputPixels: maxDimension ** 2, failOn: 'warning' });
    const meta = await image.metadata();
    if (meta.format !== 'png' || meta.width > maxDimension || meta.height > maxDimension) throw new Error('dimensiones');
    // Decode and re-encode once. No private EXIF/text or bytes after the image reach the public route.
    png = await image.png().toBuffer();
  } catch {
    throw new Error('El logotipo requiere un PNG válido de un máximo de 2048 × 2048 píxeles.');
  }
  if (png.length > maxBytes) throw new Error('El PNG normalizado supera 1 MiB. Reduce el logotipo.');
  return png;
}

export async function loadAgencyLogo(profile, file = mountedFile) {
  currentLogo = profile.branding?.logoUrl ? await normalizeAgencyPng(await readLogoFile(file)) : null;
}

export const getAgencyLogo = () => currentLogo && Buffer.from(currentLogo);

export function serveAgencyLogo(_req, res) {
  res.set('Cache-Control', 'no-store').set('X-Content-Type-Options', 'nosniff');
  if (!currentLogo) return res.status(404).end();
  return res.type('png').send(currentLogo);
}
