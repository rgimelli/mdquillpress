// electron-builder afterPack hook: on macOS without a Developer ID certificate (no CSC_LINK, as in
// local builds), sign the packed app ad hoc. Without a signature over the whole bundle a downloaded
// copy is reported as "damaged" by Gatekeeper, with Move to Trash as the only choice; signed ad hoc
// it can be opened with System Settings › Privacy & Security › Open Anyway. With CSC_LINK
// electron-builder signs with the certificate and notarizes (electron-builder.yml, mac).
const { execFileSync } = require('node:child_process');
const path = require('node:path');

exports.default = async function adhocSign(context) {
  if (context.electronPlatformName !== 'darwin' || process.env.CSC_LINK) return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
};
