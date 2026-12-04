import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

// Rodny, 1 de diciembre de 2026: modo navideño que cada persona pone o quita, con adornos reales y mesurados.

test('the Christmas mode is a per-person toggle next to light and dark, never on the client link', async () => {
  const theme = await read('src/context/ThemeContext.jsx');
  assert.match(theme, /localStorage\.getItem\('festive'\)/, 'remembered in this browser');
  assert.match(theme, /saved === 'no'\) return false/, 'whoever turns it off stays off');
  assert.match(theme, /return Date\.now\(\) < FESTIVE_SEASON_ENDS/, 'on for everyone during the season, back to normal after it');
  const notice = await read('src/components/festive/FestiveNotice.jsx');
  assert.match(notice, /if \(!festive \|\| seen \|\| navigator\.webdriver\) return null/, 'the notice shows once and only with the mode on');
  assert.match(notice, /toca el gorrito que está en el menú/, 'it says where to turn it off');
  assert.match(notice, /Quitar adornos/);
  assert.match(theme, /classList\.toggle\('navidad', on\)/);
  assert.match(theme, /startsWith\('\/compartir\/'\)/, 'the shared client link never shows it');
  assert.match(theme, /export const useFestive/);
  const sidebar = await read('src/components/layout/Sidebar.jsx');
  assert.match(sidebar, /data-sidebar-festive-toggle/);
  assert.match(sidebar, /aria-pressed=\{festive\}/);
  assert.match(sidebar, /onClick=\{toggleFestive\}/);
});

test('ornaments are real photos, decorative only, and render nothing when the mode is off', async () => {
  for (const name of ['gorro', 'guirnalda', 'esferas', 'rama', 'lazo', 'regalo', 'campanas', 'baston']) {
    const file = await stat(new URL(`../public/navidad/${name}.webp`, import.meta.url));
    assert.ok(file.size > 1000 && file.size < 60000, `${name}.webp is a small real image`);
  }
  const decor = await read('src/components/festive/FestiveDecor.jsx');
  assert.equal((decor.match(/if \(!festive\) return null;/g) || []).length, 2, 'panel ornaments and title accents render nothing when off');
  assert.match(decor, /if \(!festive\) return children;/, 'the avatar is untouched when off');
  assert.match(decor, /pointer-events-none/);
  assert.equal((decor.match(/aria-hidden="true"/g) || []).length, 3, 'every ornament is hidden from assistive technology');
  assert.doesNotMatch(decor, /className=\{[^}]*`/, 'full class names only, Tailwind purges template classes');
  const index = await read('src/index.css');
  assert.doesNotMatch(index, /navidad|snow|nieve/i, 'no CSS-drawn decorations (rejected as unreal)');
});

test('every person avatar wears the hat, every module title gets an accent, and panel ornaments stay few', async () => {
  const avatar = await read('src/components/ui/TeamAvatar.jsx');
  assert.match(avatar, /<FestiveHat/);
  // El envoltorio del gorro mide lo mismo que el avatar: si un flex lo estira, el gorro se va lejos.
  assert.match(await read('src/components/festive/FestiveDecor.jsx'), /'h-full w-full' : 'h-fit w-fit'/);
  const header = await read('src/components/ui/PageHeader.jsx');
  assert.match(header, /<FestiveTitleAccent seed=\{title\}/, 'one small ornament beside each module title');
  const files = ['src/components/modules/Dashboard.jsx', 'src/components/modules/DashboardAnnouncements.jsx', 'src/components/modules/dashboard/DashboardReminders.jsx', 'src/components/modules/NativeTasks.jsx', 'src/components/modules/Activity/ActivityMap.jsx', 'src/components/modules/Activity/OperationalCalendar.jsx', 'src/components/layout/ChaosMeter.jsx'];
  let total = 0;
  for (const file of files) total += ((await read(file)).match(/<FestiveDecor /g) || []).length;
  assert.equal(total, 14, 'fourteen fixed panel ornaments across the platform');
  const dashboard = await read('src/components/modules/Dashboard.jsx');
  assert.equal((dashboard.match(/className="relative flex min-w-0">\s*<FestiveDecor kind="rama"/g) || []).length, 2, 'on panels that clip their content the sprig hangs from the wrapper, outside the clip');
});

test('la nevada es suave, no estorba y respeta a quien pide menos movimiento', async () => {
  const snow = await read('src/components/festive/FestiveSnow.jsx');
  assert.match(snow, /if \(!festive\) return null/, 'nothing is painted with the mode off');
  assert.match(snow, /pointer-events-none fixed inset-0 z-\[45\]/, 'never takes clicks; below the header (z-50), the sidebar and dialogs');
  assert.match(snow, /motion-reduce:hidden/);
  assert.doesNotMatch(snow, /requestAnimationFrame|<canvas/, 'moved by the compositor with transform, not frame by frame (that looked choppy)');
  assert.match(snow, /MAX_FLAKES = 46/, 'few flakes');
  assert.match(await read('src/components/layout/AppLayout.jsx'), /<FestiveSnow \/>/);
});
