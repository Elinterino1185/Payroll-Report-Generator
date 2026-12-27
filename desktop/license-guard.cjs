const crypto = require('crypto');
const { execFileSync } = require('child_process');
const fs = require('fs');
const https = require('https');
const path = require('path');

const FIREBASE_PROJECT_ID = 'manifest-classifier-43zd3';
const FIRESTORE_DB_ID = 'ai-studio-payrollgenerator-fb7b3d3a-78b7-4a12-8fc9-a873f27e2b65';
const FIREBASE_API_KEY = 'AIzaSyBz_9LdpNDGEfF40vAZe6SXaOeNff7HSRk';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}`;

const SERIAL_REGEX = /^PRG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const SCHOOL_ID_REGEX = /^[A-Za-z0-9\-]+$/;
const TOKEN_REGEX = /^[A-Za-z0-9]{32,64}$/;
const FP_REGEX = /^[a-f0-9]{64}$/;

const DPAPI_ENTROPY_BYTES = [
  0x50, 0x52, 0x47, 0x2d, 0x32, 0x30, 0x32, 0x36,
  0x2d, 0x44, 0x50, 0x41, 0x50, 0x49, 0x2d, 0x53,
  0x45, 0x41, 0x4c, 0x2d, 0x39, 0x46, 0x34, 0x41,
  0x37, 0x43, 0x32, 0x45, 0x38, 0x31, 0x42, 0x36,
];

function getPowerShellExe() {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  return path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function runEncodedPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileSync(
    getPowerShellExe(),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { encoding: 'utf8', windowsHide: true, timeout: 12000 }
  ).trim();
}

function getLicenseStoragePaths(app) {
  const dir = app.getPath('userData');
  return {
    appDataDir: dir,
    licenseFile: path.join(dir, 'license.dat'),
    regPath: 'HKCU:\\Software\\PayrollReportsGenerator',
  };
}

function computeIntegrityHmac(serial, schoolIdUpper, fingerprint, token, activatedAt) {
  const sealKey = crypto
    .createHash('sha256')
    .update(`PRG-SEAL-V2|${fingerprint}|E9F4A7C281B63D50`, 'utf8')
    .digest();
  const msg = `PRG-V2|${serial}|${schoolIdUpper}|${fingerprint}|${token}|${activatedAt}`;
  return crypto.createHmac('sha256', sealKey).update(msg, 'utf8').digest('hex').toLowerCase();
}

function timingSafeHexEqual(a, b) {
  const cleanA = String(a || '').toLowerCase();
  const cleanB = String(b || '').toLowerCase();
  if (!cleanA || cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, 'utf8'), Buffer.from(cleanB, 'utf8'));
}

function getWindowsHardwareFingerprint() {
  if (process.platform !== 'win32') {
    const raw = `PRG-HW-V2|NONWIN|${process.arch}|${process.platform}`;
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').toLowerCase();
  }
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$mg = ''
try {
  $regBase = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine, [Microsoft.Win32.RegistryView]::Registry64)
  $cryptKey = $regBase.OpenSubKey('SOFTWARE\\Microsoft\\Cryptography')
  if ($null -ne $cryptKey) {
    $mg = [string]$cryptKey.GetValue('MachineGuid')
    $cryptKey.Dispose()
  }
  $regBase.Dispose()
} catch {}
if ([string]::IsNullOrWhiteSpace($mg)) {
  $mg = [string](Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography' -Name 'MachineGuid').MachineGuid
}
$bu = [string](Get-CimInstance -ClassName Win32_ComputerSystemProduct).UUID
if ([string]::IsNullOrWhiteSpace($bu)) {
  $bu = [string](Get-WmiObject -Class Win32_ComputerSystemProduct).UUID
}
$ci = [string](Get-CimInstance -ClassName Win32_Processor | Select-Object -First 1 -ExpandProperty ProcessorId)
if ([string]::IsNullOrWhiteSpace($ci)) {
  $ci = [string](Get-WmiObject -Class Win32_Processor | Select-Object -First 1 -ExpandProperty ProcessorId)
}
$mg = $mg.Trim().ToUpperInvariant()
$bu = $bu.Trim().ToUpperInvariant()
$ci = $ci.Trim().ToUpperInvariant()
if ([string]::IsNullOrWhiteSpace($mg) -and [string]::IsNullOrWhiteSpace($bu) -and [string]::IsNullOrWhiteSpace($ci)) {
  $comp = ([string]$env:COMPUTERNAME).Trim().ToUpperInvariant()
  $proc = ([string]$env:PROCESSOR_IDENTIFIER).Trim().ToUpperInvariant()
  $raw = "PRG-HW-V2|$comp|$proc"
} else {
  $raw = "PRG-HW-V2|$mg|$bu|$ci"
}
$sha = [System.Security.Cryptography.SHA256]::Create()
$bytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($raw))
([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
`;
  const fp = runEncodedPowerShell(script);
  if (!FP_REGEX.test(fp)) {
    throw new Error('Unable to read Windows hardware fingerprint.');
  }
  return fp;
}

function readProtectedLicenseBlob(app) {
  const { licenseFile, regPath } = getLicenseStoragePaths(app);
  if (process.platform !== 'win32') return null;

  let cipherB64 = '';
  if (fs.existsSync(licenseFile)) {
    try {
      const buf = fs.readFileSync(licenseFile);
      if (buf && buf.length > 0) cipherB64 = buf.toString('base64');
    } catch {
      cipherB64 = '';
    }
  }

  const entropyLiteral = DPAPI_ENTROPY_BYTES.map((b) => `0x${b.toString(16).padStart(2, '0')}`).join(',');
  const escapedReg = regPath.replace(/'/g, "''");
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$entropy = [byte[]](${entropyLiteral})
$b64 = '${cipherB64}'
if ([string]::IsNullOrWhiteSpace($b64)) {
  try {
    $b64 = [string](Get-ItemProperty -Path '${escapedReg}' -Name 'LicenseData' -ErrorAction Stop).LicenseData
  } catch { $b64 = '' }
}
if ([string]::IsNullOrWhiteSpace($b64)) { exit 0 }
$cipher = [Convert]::FromBase64String($b64)
$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($cipher, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[System.Text.Encoding]::UTF8.GetString($plain)
`;
  try {
    const rawJson = runEncodedPowerShell(script);
    if (!rawJson) return null;
    return JSON.parse(rawJson);
  } catch {
    return null;
  }
}

function saveProtectedLicenseBlob(app, receipt) {
  const { appDataDir, licenseFile, regPath } = getLicenseStoragePaths(app);
  if (process.platform !== 'win32') return;
  const json = JSON.stringify(receipt);
  const plainB64 = Buffer.from(json, 'utf8').toString('base64');
  const entropyLiteral = DPAPI_ENTROPY_BYTES.map((b) => `0x${b.toString(16).padStart(2, '0')}`).join(',');
  const escapedFile = licenseFile.replace(/'/g, "''");
  const escapedDir = appDataDir.replace(/'/g, "''");
  const escapedReg = regPath.replace(/'/g, "''");

  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$entropy = [byte[]](${entropyLiteral})
$plain = [Convert]::FromBase64String('${plainB64}')
$cipher = [System.Security.Cryptography.ProtectedData]::Protect($plain, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
if (-not (Test-Path -LiteralPath '${escapedDir}')) {
  $null = New-Item -Path '${escapedDir}' -ItemType Directory -Force
}
[System.IO.File]::WriteAllBytes('${escapedFile}', $cipher)
if (-not (Test-Path -Path '${escapedReg}')) {
  $null = New-Item -Path '${escapedReg}' -Force
}
Set-ItemProperty -Path '${escapedReg}' -Name 'LicenseData' -Value ([Convert]::ToBase64String($cipher)) -Type String
foreach ($legacy in @('ActivatedSerial','ActivatedSchoolName','ActivatedSchoolId')) {
  try { Remove-ItemProperty -Path '${escapedReg}' -Name $legacy -ErrorAction SilentlyContinue } catch {}
}
`;
  runEncodedPowerShell(script);
}

function wipeLocalLicense(app) {
  const { licenseFile, regPath } = getLicenseStoragePaths(app);
  try {
    if (fs.existsSync(licenseFile)) fs.unlinkSync(licenseFile);
  } catch {}
  if (process.platform === 'win32') {
    const escapedReg = regPath.replace(/'/g, "''");
    try {
      runEncodedPowerShell(`
foreach ($prop in @('LicenseData','ActivatedSerial','ActivatedSchoolName','ActivatedSchoolId')) {
  try { Remove-ItemProperty -Path '${escapedReg}' -Name $prop -ErrorAction SilentlyContinue } catch {}
}
`);
    } catch {}
  }
}

function validateReceiptObject(receipt, currentFp) {
  if (!receipt || typeof receipt !== 'object') return false;
  if (Number(receipt.v) !== 2) return false;
  const serial = String(receipt.serial || '').trim().toUpperCase();
  const schoolId = String(receipt.schoolId || '').trim().toUpperCase();
  const fp = String(receipt.machineFingerprint || '');
  const token = String(receipt.activationToken || '');
  const activatedAt = String(receipt.activatedAt || '');
  const integrity = String(receipt.integrity || '');

  if (!SERIAL_REGEX.test(serial)) return false;
  if (!schoolId || !SCHOOL_ID_REGEX.test(schoolId)) return false;
  if (!FP_REGEX.test(fp) || fp !== currentFp) return false;
  if (!TOKEN_REGEX.test(token)) return false;
  if (!activatedAt) return false;

  const expected = computeIntegrityHmac(serial, schoolId, fp, token, activatedAt);
  return timingSafeHexEqual(integrity, expected);
}

function verifyLocalLicense(app) {
  const fingerprint = getWindowsHardwareFingerprint();
  const receipt = readProtectedLicenseBlob(app);
  if (!receipt) {
    return {
      valid: false,
      reason: 'No valid single-PC activation was found on this computer. Please activate with an official Serial Number.',
      fingerprint,
    };
  }
  if (!validateReceiptObject(receipt, fingerprint)) {
    return {
      valid: false,
      reason: 'This copy is not bound to this PC hardware or the license record was altered. Please activate with a valid Serial Number.',
      fingerprint,
    };
  }
  return {
    valid: true,
    fingerprint,
    receipt,
  };
}

function httpsJson(method, urlStr, bodyObj = null, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const bodyBuf = bodyObj ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        timeout: timeoutMs,
        headers: bodyBuf
          ? {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Length': bodyBuf.length,
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode || 0, json, text });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('NETWORK_TIMEOUT'));
    });
    req.on('error', (err) => reject(err));
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function verifyLicenseOnline(app, receipt, currentFp) {
  const sn = String(receipt.serial || '').trim().toUpperCase();
  if (!SERIAL_REGEX.test(sn)) {
    wipeLocalLicense(app);
    return { status: 'revoked', reason: 'Invalid serial key format.' };
  }
  try {
    const resp = await httpsJson(
      'GET',
      `${FIRESTORE_BASE}/documents/serial_keys/${encodeURIComponent(sn)}?key=${FIREBASE_API_KEY}`,
      null,
      15000
    );
    if (resp.status === 404) {
      wipeLocalLicense(app);
      return {
        status: 'revoked',
        reason: `Serial Number ${sn} was removed from the license server. This installation has been locked.`,
      };
    }
    if (resp.status !== 200 || !resp.json || !resp.json.fields) {
      return { status: 'offline' };
    }
    const fields = resp.json.fields;
    const docStatus = String(fields.status?.stringValue || '');
    const docFp = String(fields.machineFingerprint?.stringValue || '');
    const docToken = String(fields.activationToken?.stringValue || '');
    const docSchoolId = String(fields.schoolId?.stringValue || '').trim().toUpperCase();

    if (docStatus === 'revoked') {
      wipeLocalLicense(app);
      return {
        status: 'revoked',
        reason: `Serial Number ${sn} has been revoked by the software owner.`,
      };
    }
    if (docStatus !== 'used') {
      wipeLocalLicense(app);
      return {
        status: 'revoked',
        reason: `Serial Number ${sn} was reactivated by the software owner. To use it on this PC again, re-enter your Serial Number while online.`,
      };
    }
    if (docFp !== currentFp || docToken !== String(receipt.activationToken || '')) {
      wipeLocalLicense(app);
      return {
        status: 'revoked',
        reason: `Serial Number ${sn} is now active on another PC. Duplicated installations are disabled automatically.`,
      };
    }
    if (docSchoolId !== String(receipt.schoolId || '').trim().toUpperCase()) {
      wipeLocalLicense(app);
      return {
        status: 'revoked',
        reason: `Assigned School ID changed for Serial Number ${sn}. Please reactivate.`,
      };
    }
    return { status: 'valid' };
  } catch {
    return { status: 'offline' };
  }
}

function createActivationToken() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(48);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

async function activateSerialOnThisPc(app, input) {
  const cleanSchoolName = String(input?.schoolName || '').trim().replace(/\s+/g, ' ');
  const cleanSchoolId = String(input?.schoolId || '').trim().replace(/\s+/g, '');
  const sn = String(input?.serialKey || '').trim().toUpperCase().replace(/\s+/g, '');

  if (!cleanSchoolName) {
    return { ok: false, error: 'Please enter your School Name.' };
  }
  if (!cleanSchoolId || !SCHOOL_ID_REGEX.test(cleanSchoolId)) {
    return { ok: false, error: 'Please enter a valid School ID (letters, numbers, or hyphens only).' };
  }
  if (!SERIAL_REGEX.test(sn)) {
    return { ok: false, error: 'Invalid Serial Number format. Expected: PRG-XXXX-XXXX-XXXX.' };
  }

  const currentFp = getWindowsHardwareFingerprint();
  const schoolNameUpper = cleanSchoolName.toUpperCase();
  const schoolIdUpper = cleanSchoolId.toUpperCase();

  let getResp;
  try {
    getResp = await httpsJson(
      'GET',
      `${FIRESTORE_BASE}/documents/serial_keys/${encodeURIComponent(sn)}?key=${FIREBASE_API_KEY}`,
      null,
      20000
    );
  } catch {
    return {
      ok: false,
      error: 'Internet connection is required to verify and bind this PC online.',
    };
  }

  if (getResp.status === 404) {
    return { ok: false, error: `Serial Number '${sn}' was not found.` };
  }
  if (getResp.status !== 200 || !getResp.json || !getResp.json.fields) {
    return { ok: false, error: `License server error (HTTP ${getResp.status}). Please try again.` };
  }

  const doc = getResp.json;
  const fields = doc.fields;
  const status = String(fields.status?.stringValue || '');
  const storedSchoolName = String(fields.schoolName?.stringValue || '').trim().replace(/\s+/g, ' ');
  const storedSchoolId = String(fields.schoolId?.stringValue || '').trim().replace(/\s+/g, '');
  const docFp = String(fields.machineFingerprint?.stringValue || '');
  const docToken = String(fields.activationToken?.stringValue || '');
  const docUsedMachine = String(fields.usedMachine?.stringValue || '');

  if (!storedSchoolName || !storedSchoolId) {
    return {
      ok: false,
      error: 'This Serial Number has not been assigned a School Name and School ID yet.',
    };
  }
  if (
    storedSchoolName.toUpperCase() !== schoolNameUpper ||
    storedSchoolId.toUpperCase() !== schoolIdUpper
  ) {
    return {
      ok: false,
      error: `School Name or School ID does not match Serial Number '${sn}'.`,
    };
  }
  if (status === 'revoked') {
    return { ok: false, error: `Serial Number '${sn}' has been revoked.` };
  }
  if (status === 'used') {
    const existingLocal = readProtectedLicenseBlob(app);
    const sameHardwarePc =
      FP_REGEX.test(docFp) &&
      docFp === currentFp &&
      TOKEN_REGEX.test(docToken);

    if (sameHardwarePc) {
      const preservedAt =
        validateReceiptObject(existingLocal, currentFp) && existingLocal.activatedAt
          ? String(existingLocal.activatedAt)
          : String(fields.usedAt?.timestampValue || '') ||
            new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const receipt = {
        v: 2,
        serial: sn,
        schoolName: storedSchoolName,
        schoolId: schoolIdUpper,
        machineFingerprint: currentFp,
        activationToken: docToken,
        activatedAt: preservedAt,
        integrity: computeIntegrityHmac(sn, schoolIdUpper, currentFp, docToken, preservedAt),
      };
      saveProtectedLicenseBlob(app, receipt);
      return { ok: true, receipt };
    }
    const hint = docUsedMachine ? `PC '${docUsedMachine}'` : 'another PC';
    return {
      ok: false,
      error: `Serial Number '${sn}' is already locked to ${hint}. Ask the software owner to reactivate it before activating this PC.`,
    };
  }
  if (status !== 'available') {
    return { ok: false, error: `Serial Number '${sn}' is not active for installation.` };
  }

  const currentCount = Number.parseInt(String(fields.activationCount?.integerValue || '0'), 10) || 0;
  const nextCount = currentCount + 1;
  const rawPc = String(process.env.COMPUTERNAME || 'Windows-PC').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim();
  const pcName = (rawPc || 'Windows-PC').slice(0, 60);
  const activationToken = createActivationToken();
  const activatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const commitBody = {
    writes: [
      {
        update: {
          name: `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}/documents/serial_keys/${sn}`,
          fields: {
            status: { stringValue: 'used' },
            usedMachine: { stringValue: pcName },
            machineFingerprint: { stringValue: currentFp },
            activationToken: { stringValue: activationToken },
            activationCount: { integerValue: String(nextCount) },
          },
        },
        updateMask: {
          fieldPaths: ['status', 'usedMachine', 'machineFingerprint', 'activationToken', 'activationCount'],
        },
        updateTransforms: [
          { fieldPath: 'usedAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: {
          updateTime: String(doc.updateTime || ''),
        },
      },
    ],
  };

  let commitResp;
  try {
    commitResp = await httpsJson(
      'POST',
      `${FIRESTORE_BASE}/documents:commit?key=${FIREBASE_API_KEY}`,
      commitBody,
      20000
    );
  } catch {
    return { ok: false, error: 'Unable to reach activation server. Check your internet and try again.' };
  }

  if (commitResp.status === 400 || commitResp.status === 409) {
    return {
      ok: false,
      error: 'This Serial Number was just claimed on another PC or modified. Ask the owner to reactivate it.',
    };
  }
  if (commitResp.status < 200 || commitResp.status >= 300) {
    return {
      ok: false,
      error: `Activation failed (HTTP ${commitResp.status}). Please try again.`,
    };
  }

  const receipt = {
    v: 2,
    serial: sn,
    schoolName: storedSchoolName,
    schoolId: schoolIdUpper,
    machineFingerprint: currentFp,
    activationToken,
    activatedAt,
    integrity: computeIntegrityHmac(sn, schoolIdUpper, currentFp, activationToken, activatedAt),
  };

  saveProtectedLicenseBlob(app, receipt);
  return { ok: true, receipt };
}

function buildLockPageHtml(reason, fingerprint) {
  const safeReason = String(reason || 'Single-PC activation required.')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const hwShort = String(fingerprint || '').slice(0, 12).toUpperCase() || 'UNKNOWN';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
<title>Payroll Reports Generator — Single-PC Activation</title>
<style>
  *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#111d18;color:#eef5f1;padding:24px}
  .card{width:100%;max-width:460px;background:#182923;border:1px solid #2b453c;border-radius:16px;padding:28px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  .badge{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8de0c4;margin-bottom:8px}
  h1{margin:0 0 8px;font-size:20px;line-height:1.3}
  .reason{font-size:13px;line-height:1.5;color:#f5c2c7;background:rgba(190,45,60,.16);border:1px solid rgba(230,90,105,.35);padding:10px 12px;border-radius:10px;margin:12px 0 18px}
  label{display:block;font-size:12px;font-weight:600;color:#b7cfc6;margin:12px 0 5px}
  input{width:100%;padding:10px 12px;border-radius:9px;border:1px solid #304c42;background:#101c17;color:#f4faf7;font-size:13px;outline:none}
  input:focus{border-color:#2ea384}
  .mono{font-family:Consolas,Monaco,monospace;text-transform:uppercase;letter-spacing:.06em}
  button{margin-top:18px;width:100%;padding:11px 16px;border:0;border-radius:10px;background:#147a63;color:#fff;font-size:13px;font-weight:700;cursor:pointer}
  button:disabled{opacity:.6;cursor:not-allowed}
  button:hover:not(:disabled){background:#116854}
  .err{margin-top:12px;font-size:12px;color:#f7b4ba;min-height:18px}
  .meta{margin-top:16px;padding-top:12px;border-top:1px solid #263d35;display:flex;justify-content:space-between;font-size:11px;color:#8aa69c}
</style>
</head>
<body>
  <div class="card">
    <div class="badge">Single-PC Hardware Lock</div>
    <h1>Activation Required</h1>
    <div class="reason">${safeReason}</div>
    <form id="actForm">
      <label for="schoolName">School Name</label>
      <input id="schoolName" type="text" required placeholder="e.g., Tinambacan National High School" />
      <label for="schoolId">School ID</label>
      <input id="schoolId" type="text" required placeholder="e.g., 303646" />
      <label for="serialKey">Serial Number</label>
      <input id="serialKey" class="mono" type="text" required placeholder="PRG-XXXX-XXXX-XXXX" />
      <button id="submitBtn" type="submit">Verify &amp; Bind to This PC</button>
      <div id="errBox" class="err"></div>
    </form>
    <div class="meta">
      <span>PC Hardware ID: ${hwShort}</span>
      <span>1 PC per Serial Number</span>
    </div>
  </div>
  <script>
    const form = document.getElementById('actForm');
    const btn = document.getElementById('submitBtn');
    const errBox = document.getElementById('errBox');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.textContent = '';
      btn.disabled = true;
      btn.textContent = 'Verifying online...';
      try {
        const res = await window.desktopApp.activateLicense({
          schoolName: document.getElementById('schoolName').value,
          schoolId: document.getElementById('schoolId').value,
          serialKey: document.getElementById('serialKey').value,
        });
        if (!res || !res.ok) {
          errBox.textContent = (res && res.error) || 'Activation failed.';
          btn.disabled = false;
          btn.textContent = 'Verify & Bind to This PC';
          return;
        }
        btn.textContent = 'Verified! Launching app...';
      } catch (err) {
        errBox.textContent = 'Unable to complete activation.';
        btn.disabled = false;
        btn.textContent = 'Verify & Bind to This PC';
      }
    });
  </script>
</body>
</html>`;
}

module.exports = {
  verifyLocalLicense,
  verifyLicenseOnline,
  activateSerialOnThisPc,
  wipeLocalLicense,
  buildLockPageHtml,
};
