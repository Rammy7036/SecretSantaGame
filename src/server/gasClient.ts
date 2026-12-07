let dynamicGasUrl: string | null = null;
let dynamicGasSecret: string | null = null;

export function setRuntimeGasConfig(url: string | null, secret: string | null) {
  dynamicGasUrl = url ? url.trim() : null;
  dynamicGasSecret = secret ? secret.trim() : null;
}

export function getEffectiveGasConfig(): {
  url: string | null;
  secret: string | null;
} {
  const envUrl = process.env.GOOGLE_APPS_SCRIPT_URL?.trim() || null;
  const envSecret = process.env.GAS_SHARED_SECRET?.trim() || null;
  return {
    url: envUrl || dynamicGasUrl,
    secret: envSecret || dynamicGasSecret,
  };
}

export function isGasBridgeEnabled(): boolean {
  const { url, secret } = getEffectiveGasConfig();
  return Boolean(url && secret);
}

export async function callGasBackend<T>(
  action: string,
  payload: Record<string, unknown> = {},
  overrideConfig?: { url: string; secret: string }
): Promise<T> {
  const effective = overrideConfig || getEffectiveGasConfig();
  if (!effective.url || !effective.secret) {
    throw new Error('Google Apps Script backend is not configured.');
  }

  const res = await fetch(effective.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      sharedSecret: effective.secret,
      payload,
    }),
    redirect: 'follow',
  });

  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Apps Script endpoint did not return JSON. Ensure Web App access is set to "Anyone".'
    );
  }

  let data: {
    ok?: boolean;
    error?: string;
    status?: number;
    data?: T;
  };
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Apps Script endpoint returned invalid JSON.');
  }

  if (!data || typeof data !== 'object' || !data.ok) {
    const err = new Error(
      data?.error || 'Apps Script request failed.'
    ) as Error & {
      status?: number;
    };
    err.status = data?.status || (res.ok ? 400 : res.status);
    throw err;
  }

  if (data.data === undefined || data.data === null) {
    const err = new Error(
      `Apps Script returned an empty data payload for "${action}".`
    ) as Error & {
      status?: number;
    };
    err.status = 502;
    throw err;
  }

  return data.data;
}
