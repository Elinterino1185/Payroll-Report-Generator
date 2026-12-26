import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64Url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );
  const unsigned = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(serviceAccount.private_key));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`OAuth token request failed (${tokenRes.status}): ${await tokenRes.text()}`);
  }
  const tokenJson = await tokenRes.json();
  return tokenJson.access_token;
}

async function main() {
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawSa) {
    console.log('FIREBASE_SERVICE_ACCOUNT not set; skipping Firestore release note sync.');
    return;
  }

  const serviceAccount = JSON.parse(rawSa);
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

  const projectId = serviceAccount.project_id || cfg.projectId;
  const databaseId = process.env.FIRESTORE_DATABASE_ID || cfg.firestoreDatabaseId || '(default)';

  const version = String(process.env.RELEASE_VERSION || '1.0.2').trim().slice(0, 32);
  const runNumber = String(process.env.RUN_NUMBER || '0').replace(/[^a-zA-Z0-9_-]/g, '');
  const shortSha = String(process.env.COMMIT_SHA || '').slice(0, 7).replace(/[^a-zA-Z0-9]/g, '');
  const slug = version.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 20) || 'rel';
  const docId = `rel_${slug}_b${runNumber}${shortSha ? `_${shortSha}` : ''}`.slice(0, 64);

  const title = String(process.env.RELEASE_TITLE || `Payroll Reports Generator v${version}`)
    .trim()
    .slice(0, 120);
  const summaryText = String(process.env.RELEASE_SUMMARY || `Automated Windows desktop build v${version}`)
    .trim()
    .slice(0, 600);
  const updateUrl = String(process.env.RELEASE_URL || '').trim().slice(0, 300);
  const safeUrl = /^https?:\/\/[^\s]+$/.test(updateUrl) ? updateUrl : '';
  const builtAt = String(process.env.RELEASE_BUILT_AT || new Date().toISOString());

  const highlights = [
    summaryText.slice(0, 200),
    `Windows installer build #${runNumber || 'latest'} completed (${builtAt.slice(0, 10)}).`,
    'Available for download from GitHub Releases and in-app auto-updater.',
  ].filter(Boolean);

  const accessToken = await getAccessToken(serviceAccount);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/release_notes/${encodeURIComponent(
    docId
  )}`;

  const payload = {
    fields: {
      id: { stringValue: docId },
      version: { stringValue: version },
      title: { stringValue: title },
      summary: { stringValue: summaryText },
      highlights: {
        arrayValue: {
          values: highlights.map((h) => ({ stringValue: h })),
        },
      },
      updateUrl: { stringValue: safeUrl },
      active: { booleanValue: true },
      publishedBy: { stringValue: 'github-actions' },
      createdAt: { timestampValue: builtAt },
      updatedAt: { timestampValue: builtAt },
    },
  };

  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Firestore write failed (${res.status}): ${await res.text()}`);
  }
  console.log(`Published in-app release note: ${docId} (v${version})`);
}

main().catch((err) => {
  console.error('Failed to publish release note to Firestore:', err);
  process.exit(1);
});
