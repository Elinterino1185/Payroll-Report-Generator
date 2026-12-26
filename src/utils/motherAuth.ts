// Mother Software Administrator session token is held strictly in JS memory
// (never persisted to localStorage or sessionStorage).
let motherToken: string | null = null;
let motherUnauthorizedHandler: (() => void) | null = null;

export interface MotherAuthStatusResponse {
  needsSetup: boolean;
  configuredViaEnv: boolean;
  hasSecurityQuestion: boolean;
  username: string;
  authenticated: boolean;
}

export interface MotherAuthSessionResponse {
  token: string;
  username: string;
  configuredViaEnv: boolean;
  hasSecurityQuestion: boolean;
}

export function getMotherToken(): string | null {
  return motherToken;
}

export function clearMotherToken(): void {
  motherToken = null;
}

export function setOnMotherUnauthorizedHandler(handler: (() => void) | null): void {
  motherUnauthorizedHandler = handler;
}

async function motherAuthFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || undefined);
  if (motherToken) {
    headers.set('Authorization', `Bearer ${motherToken}`);
  }
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401 && motherToken) {
    motherToken = null;
    motherUnauthorizedHandler?.();
  }
  return response;
}

async function readJsonSafe<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return {} as T;
  }
}

export async function fetchMotherAuthStatus(): Promise<MotherAuthStatusResponse> {
  const headers = new Headers();
  if (motherToken) {
    headers.set('Authorization', `Bearer ${motherToken}`);
  }
  const res = await fetch('/api/mother-auth/status', { headers });
  const data = await readJsonSafe<Partial<MotherAuthStatusResponse> & { error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not check Mother Administrator account status.');
  }
  return {
    needsSetup: Boolean(data.needsSetup),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestion: Boolean(data.hasSecurityQuestion),
    username: String(data.username || ''),
    authenticated: Boolean(data.authenticated),
  };
}

export async function setupMotherAccount(
  username: string,
  password: string,
  securityQuestion: string,
  securityAnswer: string
): Promise<MotherAuthSessionResponse> {
  const res = await fetch('/api/mother-auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, securityQuestion, securityAnswer }),
  });
  const data = await readJsonSafe<Partial<MotherAuthSessionResponse> & { error?: string }>(res);
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not create Mother Administrator account.');
  }
  motherToken = data.token;
  return {
    token: data.token,
    username: String(data.username || username),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestion: Boolean(data.hasSecurityQuestion),
  };
}

export async function loginMotherAccount(
  username: string,
  password: string
): Promise<MotherAuthSessionResponse> {
  const res = await fetch('/api/mother-auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await readJsonSafe<Partial<MotherAuthSessionResponse> & { error?: string }>(res);
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Invalid Mother Administrator username or password.');
  }
  motherToken = data.token;
  return {
    token: data.token,
    username: String(data.username || username),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestion: Boolean(data.hasSecurityQuestion),
  };
}

export async function logoutMotherAccount(): Promise<void> {
  const current = motherToken;
  motherToken = null;
  if (!current) return;
  try {
    await fetch('/api/mother-auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${current}` },
    });
  } catch {
    // Ignore network errors during logout
  }
}

export async function changeMotherPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; message: string }> {
  const res = await motherAuthFetch('/api/mother-auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await readJsonSafe<{ message?: string; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not update Mother Administrator password.');
  }
  return {
    ok: true,
    message: data.message || 'Mother Administrator password updated.',
  };
}

export async function updateMotherSecurityQuestion(
  currentPassword: string,
  securityQuestion: string,
  securityAnswer: string
): Promise<{ ok: true; message: string; hasSecurityQuestion: boolean }> {
  const res = await motherAuthFetch('/api/mother-auth/security-question', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, securityQuestion, securityAnswer }),
  });
  const data = await readJsonSafe<{
    message?: string;
    error?: string;
    hasSecurityQuestion?: boolean;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not save security question.');
  }
  return {
    ok: true,
    hasSecurityQuestion: Boolean(data.hasSecurityQuestion ?? true),
    message: data.message || 'Nominated security question updated.',
  };
}

export async function fetchMotherForgotQuestion(
  username: string
): Promise<{ username: string; question: string }> {
  const res = await fetch('/api/mother-auth/forgot/question', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  const data = await readJsonSafe<{
    username?: string;
    question?: string;
    error?: string;
  }>(res);
  if (!res.ok || !data.question) {
    throw new Error(data.error || 'Could not find a security question for that username.');
  }
  return {
    username: String(data.username || username),
    question: String(data.question),
  };
}

export async function resetMotherPasswordWithQuestion(
  username: string,
  answer: string,
  newPassword: string
): Promise<MotherAuthSessionResponse> {
  const res = await fetch('/api/mother-auth/forgot/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, answer, newPassword }),
  });
  const data = await readJsonSafe<Partial<MotherAuthSessionResponse> & { error?: string }>(res);
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not reset Mother Administrator password.');
  }
  motherToken = data.token;
  return {
    token: data.token,
    username: String(data.username || username),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestion: Boolean(data.hasSecurityQuestion),
  };
}
