/**
 * CLI Seed Runner — imports the 38-movie MCU release-order catalog via POST /api/admin/seed.
 *
 * Usage:
 *   ADMIN_ID_TOKEN="<firebase-id-token>" APP_URL="http://localhost:3000" npx tsx scripts/seed-mcu.ts
 */
import 'dotenv/config';

const baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
const token = (process.env.ADMIN_ID_TOKEN || '').trim();

if (!token) {
  console.error(
    'Missing ADMIN_ID_TOKEN env var. Alternatively, sign in via the web app and click "Seed 38 MCU Movies".'
  );
  process.exit(1);
}

async function run() {
  const res = await fetch(`${baseUrl}/api/admin/seed`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const data = await res.json();
  if (!res.ok) {
    console.error('Seed failed:', res.status, data);
    process.exit(1);
  }
  console.log('Seed succeeded:', data);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
