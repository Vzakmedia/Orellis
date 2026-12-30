import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Update existing Capacitor image slots using the approved web app emblem.
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const logo = 'public/images/orellis-icon-512.png';
const maskable = 'public/images/orellis-maskable-512.png';
const ios = 'ios/App/App/Assets.xcassets';
const android = 'android/app/src/main/res';
const render = (source, size, output, extra = []) =>
  execFileSync('magick', [source, '-resize', size, ...extra, '-strip', `PNG24:${output}`]);

render(logo, '1024x1024', `${ios}/AppIcon.appiconset/AppIcon-512@2x.png`);
for (const name of readdirSync(`${ios}/Splash.imageset`).filter(name => name.endsWith('.png'))) {
  render(logo, '480x480', `${ios}/Splash.imageset/${name}`, ['-background', 'white', '-gravity', 'center', '-extent', '2732x2732']);
}

for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
  const folder = `${android}/mipmap-${density}`;
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    render(maskable, `${size}x${size}`, `${folder}/${name}.png`);
  }
  const adaptive = size * 9 / 4;
  render(maskable, `${adaptive}x${adaptive}`, `${folder}/ic_launcher_foreground.png`);
}
for (const folder of readdirSync(android).filter(name => /^drawable(?:-[a-z]+dpi)?(?:-[a-z]+dpi)?$/.test(name))) {
  if (!readdirSync(`${android}/${folder}`).includes('splash.png')) continue;
  const output = `${android}/${folder}/splash.png`;
  const dimensions = execFileSync('magick', ['identify', '-format', '%w %h', output], { encoding: 'utf8' }).trim().split(' ').map(Number);
  const edge = Math.round(Math.min(...dimensions) * 0.30);
  render(logo, `${edge}x${edge}`, output, ['-background', 'white', '-gravity', 'center', '-extent', dimensions.join('x')]);
}
