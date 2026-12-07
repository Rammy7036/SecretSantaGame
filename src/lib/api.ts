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

  const res = await fetch(path, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await res.json()
    : { error: await res.text() };

  if (!res.ok) {
    throw new ApiError(
      payload?.error || `Request failed (${res.status})`,
      res.status,
      payload?.code,
      payload
    );
  }

  return payload as T;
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

export function createEvent(
  input: CreateEventInput
): Promise<CreateEventResponse> {
  return request('/api/events', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchPublicEvent(
  eventId: string
): Promise<{ event: PublicEventSummary }> {
  return request(`/api/events/${encodeURIComponent(eventId)}/public`);
}

export function joinEvent(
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
  return request(`/api/events/${encodeURIComponent(eventId)}/join`, {
    method: 'POST',
    body: JSON.stringify({ fullName }),
  });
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

