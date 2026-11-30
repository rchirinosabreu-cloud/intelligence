import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// Executed exclusively in the agency build context, before Vite sees the files.
const mark = new URL('./mark.png', import.meta.url);
await mkdir('public/assets', { recursive: true });
await mkdir('public/icons', { recursive: true });
for (const filename of ['brainstudio-logo.png', 'brainstudio-login-hero.png', 'brainstudio-wordmark-white.png',
  'brainstudio-logo-horizontal.png', 'brainstudio-mascot-tip.png', 'assets/brainstudio-logo-white.png']) {
  await copyFile(mark, 'public/' + filename);
}
for (const [filename, size] of [['favicon-32', 32], ['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512], ['icon-maskable-512', 512]]) {
  await sharp(mark.pathname).resize(size, size).png().toFile(`public/icons/${filename}.png`);
}
await writeFile('src/components/league/pixelAvatars.js', 'export const pixelAvatars = Object.freeze({});\n');
await writeFile('src/components/league/pixelPoseSheets.js', 'export const pixelPoseSheets = {};\nexport const poseFrames = {};\n');
