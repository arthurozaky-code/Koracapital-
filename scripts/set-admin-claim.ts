import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { grantAdminCustomClaim } from '../server/adminClaims';

/**
 * Usage (requires roles/firebaseauth.admin via Application Default Credentials):
 *   npx tsx scripts/set-admin-claim.ts <email> [--revoke]
 */
async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  const revoke = process.argv.includes('--revoke');
  if (!email || !email.includes('@')) {
    console.error('Usage: npx tsx scripts/set-admin-claim.ts <email> [--revoke]');
    process.exit(1);
  }

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId: string };
  const app = getApps().length ? getApp() : initializeApp({ projectId: config.projectId });
  const auth = getAuth(app);

  const user = await auth.getUserByEmail(email);
  const res = await grantAdminCustomClaim(auth, user.uid, !revoke);
  console.log(
    revoke
      ? `Admin Custom Claim revoked for ${email} (uid=${res.uid}). User must refresh ID token.`
      : `Admin Custom Claim granted for ${email} (uid=${res.uid}). User must refresh ID token.`
  );
}

main().catch((err) => {
  console.error('Failed to update admin Custom Claim:', err instanceof Error ? err.message : err);
  process.exit(1);
});
