import {
  BudgetVoteChoice,
  EventType,
  HostDashboardData,
  HostParticipationResult,
  HostSessionUser,
  OwnerAnalyticsOverview,
  ParticipantHubData,
  PublicEventSummary,
} from '../shared/types';

// Host session token is kept strictly in JS memory (never localStorage/sessionStorage).
let inMemoryHostSession: HostSessionUser | null = null;
const sessionListeners = new Set<(user: HostSessionUser | null) => void>();

export function getHostSession(): HostSessionUser | null {
  return inMemoryHostSession;
}

export function setHostSession(user: HostSessionUser | null): void {
  inMemoryHostSession = user;
  sessionListeners.forEach((cb) => cb(user));
}

export function subscribeHostSession(
  cb: (user: HostSessionUser | null) => void
): () => void {
  sessionListeners.add(cb);
  return () => {
    sessionListeners.delete(cb);
  };
}

// Lightweight in-memory seed cache so post-create / post-join redirects render immediately
const participantHubSeedCache = new Map<string, ParticipantHubData>();
const hostDashboardSeedCache = new Map<string, HostDashboardData>();

export function seedParticipantHub(
  eventId: string,
  participantToken: string,
  data: ParticipantHubData
): void {
  participantHubSeedCache.set(
    `${eventId.trim().toUpperCase()}::${participantToken}`,
    data
  );
}

export function consumeParticipantHubSeed(
  eventId: string,
  participantToken: string
): ParticipantHubData | null {
  const key = `${eventId.trim().toUpperCase()}::${participantToken}`;
  const item = participantHubSeedCache.get(key) || null;
  if (item) participantHubSeedCache.delete(key);
  return item;
}

export function seedHostDashboard(
  eventId: string,
  data: HostDashboardData
): void {
  hostDashboardSeedCache.set(eventId.trim().toUpperCase(), data);
}

export function consumeHostDashboardSeed(
  eventId: string
): HostDashboardData | null {
  const key = eventId.trim().toUpperCase();
  const item = hostDashboardSeedCache.get(key) || null;
  if (item) hostDashboardSeedCache.delete(key);
  return item;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 400,
    code?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_BASE = (
  (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path}`;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  extraHeaders: Record<string, string> = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  if (inMemoryHostSession?.token && !headers.Authorization) {
    headers.Authorization = `Bearer ${inMemoryHostSession.token}`;
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      ...options,
      headers: {
        ...headers,
        ...(options.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new ApiError(
      'Unable to connect to the Secret Santa server. Check your internet connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const looksLikeJson =
    contentType.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (!looksLikeJson) {
    const looksLikeHtml =
      contentType.includes('text/html') ||
      /^<!doctype\s+html/i.test(trimmed) ||
      /^<html/i.test(trimmed);
    throw new ApiError(
      looksLikeHtml
        ? 'Backend API is unreachable on this host (received HTML instead of JSON). Please ensure the Express server is running or VITE_API_BASE_URL is configured.'
        : trimmed || `Unexpected server response (${res.status}).`,
      res.status === 200 ? 502 : res.status,
      looksLikeHtml ? 'API_UNREACHABLE' : 'INVALID_RESPONSE'
    );
  }

  let payload: Record<string, unknown> | null = null;
  try {
    payload = trimmed ? (JSON.parse(trimmed) as Record<string, unknown>) : null;
  } catch {
    throw new ApiError(
      'The server returned an unreadable JSON response. Please try again.',
      res.status === 200 ? 502 : res.status,
      'INVALID_JSON'
    );
  }

  if (!res.ok || payload?.ok === false) {
    throw new ApiError(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Request failed (${res.status})`,
      typeof payload?.status === 'number' ? payload.status : res.status,
      typeof payload?.code === 'string' ? payload.code : undefined,
      payload || undefined
    );
  }

  if (
    payload &&
    payload.ok === true &&
    'data' in payload &&
    payload.data !== undefined
  ) {
    return payload.data as T;
  }

  if (!payload || typeof payload !== 'object') {
    throw new ApiError(
      'The server returned an empty response. Please try again.',
      502,
      'EMPTY_RESPONSE'
    );
  }

  return payload as unknown as T;
}

export interface SystemCapabilities {
  backendMode: 'express-local' | 'google-apps-script';
  firebaseAuthEnabled: boolean;
  googleClientId: string | null;
  emailOtpConfigured: boolean;
  gasConfigured: boolean;
  ownerSetupRequired: boolean;
}

export function fetchCapabilities(): Promise<SystemCapabilities> {
  return request<SystemCapabilities>('/api/capabilities');
}

export function trackVisit(visitorId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/api/analytics/visit', {
    method: 'POST',
    body: JSON.stringify({ visitorId }),
  });
}

// Host Authentication
export function requestEmailOtp(
  email: string
): Promise<{ ok: boolean; expiresInMinutes: number }> {
  return request('/api/auth/otp/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function verifyEmailOtp(
  email: string,
  code: string
): Promise<{ user: HostSessionUser }> {
  return request('/api/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  });
}

export function verifyGoogleAuth(payload: {
  firebaseIdToken?: string;
  idToken?: string;
}): Promise<{ user: HostSessionUser }> {
  return request('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchMyHostEvents(): Promise<{
  events: Array<
    PublicEventSummary & {
      hostParticipates: boolean;
      hostAuthMethod: string;
      drawnAt: string | null;
    }
  >;
}> {
  return request('/api/host/my-events');
}

// Event Creation & Joining
export interface CreateEventInput {
  hostName: string;
  eventName?: string;
  eventType: EventType;
  description: string;
  exchangeDate: string;
  currency: string;
  suggestedMinBudget: number;
  suggestedMaxBudget: number;
  hostParticipates: boolean;
  authMode: 'authenticated' | 'guest';
}

export interface CreateEventResponse {
  event: PublicEventSummary;
  invitePath: string;
  hostManagePath: string;
  hostParticipantPath: string | null;
}

export async function createEvent(
  input: CreateEventInput
): Promise<CreateEventResponse> {
  const res = await request<
    Partial<CreateEventResponse> & {
      hostToken?: string;
      hostParticipantToken?: string | null;
      error?: string;
    }
  >('/api/events', {
    method: 'POST',
    body: JSON.stringify(input),
  });

  if (
    !res ||
    !res.event ||
    typeof res.event.eventId !== 'string' ||
    !res.event.eventId.trim()
  ) {
    throw new ApiError(
      res?.error ||
        'Event creation failed: server did not return an Event ID. Please check the backend connection and try again.',
      502,
      'INVALID_CREATE_RESPONSE'
    );
  }

  const invitePath =
    res.invitePath || `/join/${encodeURIComponent(res.event.eventId)}`;
  const hostManagePath =
    res.hostManagePath ||
    (res.hostToken
      ? `/host/${encodeURIComponent(res.event.eventId)}/${encodeURIComponent(res.hostToken)}`
      : '');

  if (!hostManagePath) {
    throw new ApiError(
      'Event creation failed: server did not return a Host Dashboard link.',
      502,
      'INVALID_CREATE_RESPONSE'
    );
  }

  return {
    event: res.event,
    invitePath,
    hostManagePath,
    hostParticipantPath:
      res.hostParticipantPath ??
      (res.hostParticipantToken
        ? `/p/${encodeURIComponent(res.event.eventId)}/${encodeURIComponent(res.hostParticipantToken)}`
        : null),
  };
}

export function fetchPublicEvent(
  eventId: string
): Promise<{ event: PublicEventSummary }> {
  return request(`/api/events/${encodeURIComponent(eventId)}/public`);
}

export async function joinEvent(
  eventId: string,
  fullName: string
): Promise<{
  participant: {
    participantId: string;
    fullName: string;
    joinedAt: string;
  };
  participantPath: string;
  event: PublicEventSummary;
}> {
  const res = await request<{
    participant?: {
      participantId: string;
      fullName: string;
      joinedAt: string;
    };
    participantPath?: string;
    participantToken?: string;
    event?: PublicEventSummary;
    error?: string;
  }>(`/api/events/${encodeURIComponent(eventId)}/join`, {
    method: 'POST',
    body: JSON.stringify({ fullName }),
  });

  if (
    !res?.event?.eventId ||
    !res?.participant?.participantId ||
    (!res.participantPath && !res.participantToken)
  ) {
    throw new ApiError(
      res?.error ||
        'Unable to join event: server returned an incomplete response.',
      502,
      'INVALID_JOIN_RESPONSE'
    );
  }

  return {
    participant: res.participant,
    participantPath:
      res.participantPath ||
      `/p/${encodeURIComponent(res.event.eventId)}/${encodeURIComponent(res.participantToken!)}`,
    event: res.event,
  };
}

// Participant Hub
export function fetchParticipantHub(
  eventId: string,
  participantToken: string
): Promise<ParticipantHubData> {
  return request(
    `/api/p/${encodeURIComponent(eventId)}/${encodeURIComponent(participantToken)}`
  );
}

export function submitBudgetVote(
  eventId: string,
  participantToken: string,
  payload: {
    choice: BudgetVoteChoice;
    suggestedMin?: number | null;
    suggestedMax?: number | null;
  }
): Promise<ParticipantHubData> {
  return request(
    `/api/p/${encodeURIComponent(eventId)}/${encodeURIComponent(participantToken)}/vote`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function markRevealDone(
  eventId: string,
  participantToken: string
): Promise<ParticipantHubData> {
  return request(
    `/api/p/${encodeURIComponent(eventId)}/${encodeURIComponent(participantToken)}/reveal-done`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

// Host Dashboard
export function fetchHostDashboard(
  eventId: string,
  hostToken?: string
): Promise<HostDashboardData> {
  const headers: Record<string, string> = {};
  if (hostToken) {
    headers['X-Host-Token'] = hostToken;
  }
  return request(
    `/api/host/events/${encodeURIComponent(eventId)}`,
    { method: 'GET' },
    headers
  );
}

export function finalizeEventBudget(
  eventId: string,
  payload: { finalMinBudget: number; finalMaxBudget: number },
  hostToken?: string
): Promise<HostDashboardData> {
  const headers: Record<string, string> = {};
  if (hostToken) {
    headers['X-Host-Token'] = hostToken;
  }
  return request(
    `/api/host/events/${encodeURIComponent(eventId)}/budget`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    headers
  );
}

export function setHostParticipation(
  eventId: string,
  participate: boolean,
  hostToken?: string
): Promise<HostParticipationResult> {
  const headers: Record<string, string> = {};
  if (hostToken) {
    headers['X-Host-Token'] = hostToken;
  }
  return request(
    `/api/host/events/${encodeURIComponent(eventId)}/participation`,
    {
      method: 'POST',
      body: JSON.stringify({ participate }),
    },
    headers
  );
}

export function startSecretSantaDraw(
  eventId: string,
  hostToken?: string
): Promise<HostDashboardData> {
  const headers: Record<string, string> = {};
  if (hostToken) {
    headers['X-Host-Token'] = hostToken;
  }
  return request(
    `/api/host/events/${encodeURIComponent(eventId)}/draw`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
    headers
  );
}

export function deleteEvent(
  eventId: string,
  hostToken?: string
): Promise<{ ok: boolean }> {
  const headers: Record<string, string> = {};
  if (hostToken) {
    headers['X-Host-Token'] = hostToken;
  }
  return request(
    `/api/host/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
    },
    headers
  );
}

// Owner Analytics (strictly aggregate, passphrase/claim protected)
export function setupOwnerPassphrase(
  passphrase: string
): Promise<{ ok: boolean; ownerToken: string }> {
  return request('/api/owner/setup', {
    method: 'POST',
    body: JSON.stringify({ passphrase }),
  });
}

export function loginOwnerAnalytics(
  passphrase: string
): Promise<{ ok: boolean; ownerToken: string }> {
  return request('/api/owner/login', {
    method: 'POST',
    body: JSON.stringify({ passphrase }),
  });
}

export function fetchOwnerAnalytics(
  ownerToken: string
): Promise<OwnerAnalyticsOverview> {
  return request(
    '/api/owner/analytics',
    { method: 'GET' },
    { Authorization: `Bearer ${ownerToken}` }
  );
}

export interface OwnerGasConfigResponse {
  connected: boolean;
  gasUrl: string;
  sharedSecret: string;
  appsScriptSource: string;
}

export function fetchOwnerGasConfig(
  ownerToken: string
): Promise<OwnerGasConfigResponse> {
  return request(
    '/api/owner/gas-config',
    { method: 'GET' },
    { Authorization: `Bearer ${ownerToken}` }
  );
}

export function saveOwnerGasConfig(
  ownerToken: string,
  gasUrl: string
): Promise<{ ok: boolean; connected: boolean }> {
  return request(
    '/api/owner/gas-config',
    {
      method: 'POST',
      body: JSON.stringify({ gasUrl }),
    },
    { Authorization: `Bearer ${ownerToken}` }
  );
}

