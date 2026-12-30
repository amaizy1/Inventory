// Session Bearer token lives strictly in JS memory (never localStorage / sessionStorage / IndexedDB).
let activeSessionToken: string | null = null;

export interface AuthStatusResult {
  configured: boolean;
  reachable: boolean;
}

export interface LoginResult {
  ok: boolean;
  username?: string;
  lockedUntil?: number;
  configured?: boolean;
  error?: string;
}

export function getActiveSessionToken(): string | null {
  return activeSessionToken;
}

export function clearActiveSessionToken(): void {
  activeSessionToken = null;
}

export async function checkServerAuthStatus(): Promise<AuthStatusResult> {
  try {
    const res = await fetch('/api/auth/status', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return { configured: false, reachable: false };
    }
    const data = (await res.json()) as { configured?: boolean };
    return { configured: Boolean(data.configured), reachable: true };
  } catch {
    return { configured: false, reachable: false };
  }
}

export async function loginWithServer(params: {
  username: string;
  password: string;
}): Promise<LoginResult> {
  const cleanUser = params.username.trim();
  if (!cleanUser || !params.password) {
    return { ok: false, error: 'Enter both User ID and Password.' };
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        username: cleanUser,
        password: params.password,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      username?: string;
      lockedUntil?: number;
      configured?: boolean;
      error?: string;
    };

    if (!res.ok || !data.ok || !data.token) {
      return {
        ok: false,
        configured: data.configured,
        lockedUntil: data.lockedUntil,
        error: data.error || 'Invalid User ID or Password.',
      };
    }

    activeSessionToken = data.token;
    return {
      ok: true,
      username: data.username || cleanUser,
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach login server. Check internet connection.',
    };
  }
}

export async function verifyCurrentSession(): Promise<{
  authenticated: boolean;
  username?: string;
}> {
  if (!activeSessionToken) return { authenticated: false };
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${activeSessionToken}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      activeSessionToken = null;
      return { authenticated: false };
    }
    const data = (await res.json()) as { authenticated?: boolean; username?: string };
    if (!data.authenticated) {
      activeSessionToken = null;
      return { authenticated: false };
    }
    return { authenticated: true, username: data.username };
  } catch {
    return { authenticated: false };
  }
}

export async function logoutFromServer(): Promise<void> {
  const token = activeSessionToken;
  activeSessionToken = null;
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Token is already cleared from memory
  }
}
