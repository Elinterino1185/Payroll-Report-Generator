// Administrator session token is kept strictly in JS memory (never localStorage/sessionStorage).
let adminToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export const SECURITY_QUESTION_PRESETS: string[] = [
  'What is the name of the first school where you worked or studied?',
  "What is your mother's maiden name?",
  'In what city or municipality were you born?',
  'What was the name of your childhood pet?',
  'What is the name of your favorite teacher?',
  'What was the model of your first mobile phone?',
];

export interface SecurityQuestionInput {
  question: string;
  answer: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  configuredViaEnv: boolean;
  hasSecurityQuestions: boolean;
  username: string;
  email: string;
  authenticated: boolean;
}

export interface AuthSessionResponse {
  token: string;
  username: string;
  email: string;
  configuredViaEnv: boolean;
  hasSecurityQuestions: boolean;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

export function clearAdminToken(): void {
  adminToken = null;
}

export function setOnUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || undefined);
  if (adminToken) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  }
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401 && adminToken) {
    adminToken = null;
    unauthorizedHandler?.();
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

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const headers = new Headers();
  if (adminToken) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  }
  const res = await fetch('/api/auth/status', { headers });
  const data = await readJsonSafe<Partial<AuthStatusResponse> & { error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not check login status.');
  }
  return {
    needsSetup: Boolean(data.needsSetup),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestions: Boolean(data.hasSecurityQuestions),
    username: String(data.username || ''),
    email: String(data.email || ''),
    authenticated: Boolean(data.authenticated),
  };
}

export async function setupAdminAccount(
  username: string,
  email: string,
  password: string,
  securityQuestions: SecurityQuestionInput[]
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password, securityQuestions }),
  });
  const data = await readJsonSafe<Partial<AuthSessionResponse> & { error?: string }>(res);
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not create administrator account.');
  }
  adminToken = data.token;
  return {
    token: data.token,
    username: String(data.username || username),
    email: String(data.email || email),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestions: Boolean(data.hasSecurityQuestions),
  };
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await readJsonSafe<Partial<AuthSessionResponse> & { error?: string }>(res);
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Invalid username or password.');
  }
  adminToken = data.token;
  return {
    token: data.token,
    username: String(data.username || username),
    email: String(data.email || ''),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestions: Boolean(data.hasSecurityQuestions),
  };
}

export async function logoutAdmin(): Promise<void> {
  const current = adminToken;
  adminToken = null;
  if (!current) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${current}` },
    });
  } catch {
    // Ignore network errors during logout
  }
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; message: string }> {
  const res = await authFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await readJsonSafe<{ message?: string; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not update password.');
  }
  return {
    ok: true,
    message: data.message || 'Administrator password updated successfully.',
  };
}

export async function updateAdminSecurityQuestions(
  currentPassword: string,
  securityQuestions: SecurityQuestionInput[]
): Promise<{ ok: true; message: string; hasSecurityQuestions: boolean }> {
  const res = await authFetch('/api/auth/security-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, securityQuestions }),
  });
  const data = await readJsonSafe<{
    message?: string;
    error?: string;
    hasSecurityQuestions?: boolean;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not save security questions.');
  }
  return {
    ok: true,
    hasSecurityQuestions: Boolean(data.hasSecurityQuestions ?? true),
    message: data.message || 'Security questions saved for password recovery.',
  };
}

export async function fetchForgotPasswordQuestions(
  username: string
): Promise<{ username: string; questions: string[] }> {
  const res = await fetch('/api/auth/forgot/questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  const data = await readJsonSafe<{
    username?: string;
    questions?: string[];
    error?: string;
  }>(res);
  if (!res.ok || !Array.isArray(data.questions) || data.questions.length < 2) {
    throw new Error(data.error || 'Could not load security questions for that username.');
  }
  return {
    username: String(data.username || username),
    questions: data.questions.map((q) => String(q)),
  };
}

export async function resetPasswordWithSecurityQuestions(
  username: string,
  answers: string[],
  newPassword: string
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/forgot/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, answers, newPassword }),
  });
  const data = await readJsonSafe<Partial<AuthSessionResponse> & { error?: string }>(res);
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not reset password.');
  }
  adminToken = data.token;
  return {
    token: data.token,
    username: String(data.username || username),
    email: String(data.email || ''),
    configuredViaEnv: Boolean(data.configuredViaEnv),
    hasSecurityQuestions: Boolean(data.hasSecurityQuestions),
  };
}
