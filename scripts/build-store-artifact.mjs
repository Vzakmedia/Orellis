import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (exit ${result.status ?? 'unknown'}).`);
  return result.stdout;
}

function prepare(platform) {
  run('pnpm', ['prepare:mobile']);
  run('pnpm', ['exec', 'cap', 'sync', platform]);
}

function buildIos() {
  if (process.platform !== 'darwin') throw new Error('The signed iOS build requires macOS with Xcode.');
  run('xcodebuild', ['-version']);
  const team = process.env.ORELLIS_APPLE_TEAM_ID;
  if (!/^[A-Z0-9]{10}$/.test(team ?? '')) throw new Error('Set ORELLIS_APPLE_TEAM_ID to your organization’s Apple Team ID.');
  prepare('ios');
  const output = resolve('build/store/ios');
  const archive = resolve(output, 'Orellis.xcarchive');
  const exportDirectory = resolve(output, 'export');
  const options = resolve(output, 'ExportOptions.plist');
  if (existsSync(archive) || existsSync(exportDirectory)) throw new Error('Move the previous iOS archive/export out of build/store/ios before building again.');
  mkdirSync(output, { recursive: true });
  writeFileSync(options, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>export</string>
<key>teamID</key><string>${team}</string>
<key>signingStyle</key><string>automatic</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
`);
  run('xcodebuild', ['-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Release', '-destination', 'generic/platform=iOS', '-archivePath', archive, `DEVELOPMENT_TEAM=${team}`, 'archive']);
  run('xcodebuild', ['-exportArchive', '-archivePath', archive, '-exportPath', exportDirectory, '-exportOptionsPlist', options]);
  const artifacts = readdirSync(exportDirectory).filter(file => file.endsWith('.ipa'));
  if (artifacts.length !== 1) throw new Error('Expected one signed IPA in the Xcode export directory.');
  console.log(`Signed iOS upload artifact: ${resolve(exportDirectory, artifacts[0])}. Not uploaded.`);
}

function buildAndroid() {
  if (process.platform === 'win32') throw new Error('Use Android Studio to generate the signed AAB on Windows.');
  run('java', ['-version']);
  if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT && !existsSync('android/local.properties')) {
    throw new Error('Configure the Android SDK in ANDROID_HOME or android/local.properties.');
  }
  if (!existsSync('android/keystore.properties')) throw new Error('Configure android/keystore.properties locally with the approved Play upload key.');
  prepare('android');
  run('./gradlew', [':app:bundleRelease'], { cwd: 'android' });
  const bundle = 'android/app/build/outputs/bundle/release/app-release.aab';
  const verified = run('jarsigner', ['-J-Duser.language=en', '-verify', bundle], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (!/\bjar verified\./i.test(verified)) throw new Error('The Android bundle did not pass signing verification.');
  mkdirSync('build/store/android', { recursive: true });
  copyFileSync(bundle, 'build/store/android/orellis-release.aab');
  console.log('Signed Android upload artifact: build/store/android/orellis-release.aab. Not uploaded.');
}

try {
  const platform = process.argv[2];
  if (platform === 'ios') buildIos();
  else if (platform === 'android') buildAndroid();
  else throw new Error('Choose ios or android.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
