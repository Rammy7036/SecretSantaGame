import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  isGasBridgeEnabled,
  callGasBackend,
  setRuntimeGasConfig,
  getEffectiveGasConfig,
} from './src/server/gasClient';
import {
  CentralSpreadsheetStore,
  StoreError,
  verifyBearerToken,
} from './src/server/store';
import { deriveDefaultEventName } from './src/shared/secretSantaCore';
import { HostSessionUser } from './src/shared/types';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const store = new CentralSpreadsheetStore();

// Restore persisted runtime Google Apps Script connection if configured
setRuntimeGasConfig(
  store.getConfigurationValue('GOOGLE_APPS_SCRIPT_URL'),
  store.getConfigurationValue('GAS_SHARED_SECRET')
);

interface FirebaseWebConfig {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebConfig(): FirebaseWebConfig | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseWebConfig;
    if (raw.apiKey && raw.projectId) return raw;
    return null;
  } catch {
    return null;
  }
}

const firebaseWebConfig = loadFirebaseWebConfig();

app.set('trust proxy', true);
app.use(express.json({ limit: '64kb' }));

// Security headers + optional CORS for static Firebase Hosting deployments pointing via VITE_API_BASE_URL
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.path.startsWith('/api/')) {
    const origin = req.header('Origin');
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Host-Token'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

// Sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();
function rateLimit(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucket}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) || []).filter(
      (ts) => now - ts < windowMs
    );
    if (history.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}

function extractHostSession(
  req: Request
): { email: string; authMethod: 'google' | 'email_otp' } | null {
  const authHeader = req.header('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifyBearerToken<{
    role?: string;
    email?: string;
    authMethod?: 'google' | 'email_otp';
  }>(token);
  if (!payload || payload.role !== 'host' || !payload.email) return null;
  return {
    email: payload.email,
    authMethod: payload.authMethod === 'google' ? 'google' : 'email_otp',
  };
}

function extractHostSessionEmail(req: Request): string | null {
  return extractHostSession(req)?.email || null;
}

function requireOwnerBearer(req: Request): void {
  const authHeader = req.header('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new StoreError('Owner authentication required.', 401, 'UNAUTHORIZED');
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyBearerToken<{ role?: string }>(token);
  if (!payload || payload.role !== 'owner') {
    throw new StoreError('Invalid or expired owner session.', 401, 'UNAUTHORIZED');
  }
}

function handleError(res: Response, err: unknown) {
  if (err instanceof StoreError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message =
    err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(status).json({ error: message });
}

// Health & Capabilities
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/capabilities', (_req, res) => {
  const gasConfigured = isGasBridgeEnabled();
  res.json({
    backendMode: gasConfigured ? 'google-apps-script' : 'express-local',
    firebaseAuthEnabled: Boolean(firebaseWebConfig?.apiKey),
    googleClientId: process.env.VITE_GOOGLE_CLIENT_ID?.trim() || null,
    emailOtpConfigured: gasConfigured,
    gasConfigured,
    ownerSetupRequired: store.isOwnerSetupRequired(),
  });
});

// Visitor Analytics
app.post(
  '/api/analytics/visit',
  rateLimit('visit', 60, 60_000),
  async (req, res) => {
    try {
      const visitorId = String(req.body?.visitorId || '');
      if (isGasBridgeEnabled()) {
        await callGasBackend('recordVisit', { visitorId });
      } else {
        await store.recordVisit(visitorId);
      }
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  }
);

// Host Authentication: Email OTP (via free Google Apps Script MailApp)
app.post(
  '/api/auth/otp/request',
  rateLimit('otp_req', 5, 60_000),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '');
      if (!isGasBridgeEnabled()) {
        res.status(503).json({
          error:
            'Email OTP activates once your Google Apps Script Web App URL is connected so MailApp can send verification codes at ₹0 cost. Use Google Sign-In or Continue as Guest right now.',
          code: 'EMAIL_NOT_CONFIGURED',
        });
        return;
      }

      const result = await callGasBackend<{ expiresInMinutes: number }>(
        'requestOtp',
        { email }
      );
      res.json({ ok: true, expiresInMinutes: result.expiresInMinutes });
    } catch (err) {
      handleError(res, err);
    }
  }
);

app.post(
  '/api/auth/otp/verify',
  rateLimit('otp_verify', 10, 60_000),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '');
      const code = String(req.body?.code || '');
      if (isGasBridgeEnabled()) {
        const verified = await callGasBackend<{ email: string; name: string }>(
          'verifyOtp',
          { email, code }
        );
        const user = store.createHostSession(
          verified.email,
          verified.name,
          'email_otp'
        );
        res.json({ user });
        return;
      }

      const user = store.verifyOtp(email, code);
      res.json({ user });
    } catch (err) {
      handleError(res, err);
    }
  }
);

// Host Authentication: Google Sign-In Verification (Firebase Auth or GIS)
app.post(
  '/api/auth/google',
  rateLimit('google_auth', 15, 60_000),
  async (req, res) => {
    try {
      const firebaseIdToken = String(req.body?.firebaseIdToken || '').trim();
      const idToken = String(req.body?.idToken || '').trim();

      if (firebaseIdToken) {
        if (!firebaseWebConfig?.apiKey) {
          throw new StoreError(
            'Firebase Authentication is not configured on this server.',
            503,
            'GOOGLE_NOT_CONFIGURED'
          );
        }

        const lookupRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebConfig.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: firebaseIdToken }),
          }
        );

        if (!lookupRes.ok) {
          throw new StoreError('Invalid Firebase Google Sign-In token.', 401);
        }

        const lookupJson = (await lookupRes.json()) as {
          users?: Array<{
            email?: string;
            emailVerified?: boolean;
            displayName?: string;
          }>;
        };
        const fbUser = lookupJson.users?.[0];
        if (!fbUser?.email || !fbUser.emailVerified) {
          throw new StoreError('Google account email is not verified.', 401);
        }

        const user: HostSessionUser = store.createHostSession(
          fbUser.email,
          fbUser.displayName || fbUser.email.split('@')[0],
          'google'
        );
        res.json({ user });
        return;
      }

      const clientId = process.env.VITE_GOOGLE_CLIENT_ID?.trim();
      if (!clientId) {
        throw new StoreError(
          'Google Sign-In is not configured on this server.',
          503,
          'GOOGLE_NOT_CONFIGURED'
        );
      }
      if (!idToken) {
        throw new StoreError('Missing Google ID token.', 400);
      }

      const tokenInfoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      if (!tokenInfoRes.ok) {
        throw new StoreError('Invalid Google Sign-In token.', 401);
      }
      const info = (await tokenInfoRes.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string;
        name?: string;
      };

      if (info.aud !== clientId) {
        throw new StoreError('Google token audience mismatch.', 401);
      }
      if (!info.email || info.email_verified !== 'true') {
        throw new StoreError('Google account email is not verified.', 401);
      }

      const user: HostSessionUser = store.createHostSession(
        info.email,
        info.name || info.email.split('@')[0],
        'google'
      );
      res.json({ user });
    } catch (err) {
      handleError(res, err);
    }
  }
);

// Authenticated Host Events List
app.get('/api/host/my-events', async (req, res) => {
  try {
    const email = extractHostSessionEmail(req);
    if (!email) {
      throw new StoreError('Sign in with Google or Email OTP first.', 401);
    }
    if (isGasBridgeEnabled()) {
      const events = await callGasBackend('listHostEvents', { email });
      res.json({ events });
      return;
    }
    res.json({ events: store.listHostEventsByEmail(email) });
  } catch (err) {
    handleError(res, err);
  }
});

// Create Event
app.post(
  '/api/events',
  rateLimit('create_event', 20, 60_000),
  async (req, res) => {
    try {
      const hostSession = extractHostSession(req);
      const authMode =
        req.body?.authMode === 'authenticated' && hostSession
          ? 'authenticated'
          : 'guest';

      const hostNameRaw = String(req.body?.hostName || '');
      const eventTypeRaw = req.body?.eventType || 'Friends';
      const rawEventName = String(req.body?.eventName || '').trim();
      const payload = {
        hostName: hostNameRaw,
        eventName:
          rawEventName || deriveDefaultEventName(hostNameRaw, eventTypeRaw),
        eventType: eventTypeRaw,
        description: String(req.body?.description || ''),
        exchangeDate: String(req.body?.exchangeDate || ''),
        currency: String(req.body?.currency || 'USD'),
        suggestedMinBudget: Number(req.body?.suggestedMinBudget),
        suggestedMaxBudget: Number(req.body?.suggestedMaxBudget),
        hostParticipates: Boolean(req.body?.hostParticipates),
        authMethod: (authMode === 'authenticated' && hostSession
          ? hostSession.authMethod
          : 'guest') as 'google' | 'email_otp' | 'guest',
        hostEmail:
          authMode === 'authenticated' && hostSession
            ? hostSession.email
            : null,
      };

      const result = isGasBridgeEnabled()
        ? await callGasBackend<Awaited<ReturnType<typeof store.createEvent>>>(
            'createEvent',
            payload
          )
        : await store.createEvent(payload);

      if (!result?.event?.eventId || !result?.hostToken) {
        throw new StoreError(
          'Event creation failed: backend returned an incomplete event response.',
          502
        );
      }

      res.status(201).json({
        event: result.event,
        invitePath: `/join/${encodeURIComponent(result.event.eventId)}`,
        hostManagePath: `/host/${encodeURIComponent(result.event.eventId)}/${encodeURIComponent(result.hostToken)}`,
        hostParticipantPath: result.hostParticipantToken
          ? `/p/${encodeURIComponent(result.event.eventId)}/${encodeURIComponent(result.hostParticipantToken)}`
          : null,
      });
    } catch (err) {
      handleError(res, err);
    }
  }
);

// Public Event Info
app.get('/api/events/:eventId/public', async (req, res) => {
  try {
    const event = isGasBridgeEnabled()
      ? await callGasBackend('getPublicEvent', { eventId: req.params.eventId })
      : store.getPublicEvent(req.params.eventId);
    res.json({ event });
  } catch (err) {
    handleError(res, err);
  }
});

// Join Event
app.post(
  '/api/events/:eventId/join',
  rateLimit('join_event', 30, 60_000),
  async (req, res) => {
    try {
      const fullName = String(req.body?.fullName || '');
      const result = isGasBridgeEnabled()
        ? await callGasBackend<Awaited<ReturnType<typeof store.joinEvent>>>(
            'joinEvent',
            { eventId: req.params.eventId, fullName }
          )
        : await store.joinEvent(req.params.eventId, fullName);

      if (!result?.event?.eventId || !result?.participantToken) {
        throw new StoreError(
          'Could not join event: backend returned an incomplete response.',
          502
        );
      }

      res.status(201).json({
        participant: result.participant,
        participantPath: `/p/${encodeURIComponent(result.event.eventId)}/${encodeURIComponent(result.participantToken)}`,
        event: result.event,
      });
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        (err as { status?: number }).status === 409 &&
        String((err as { message?: string }).message || '')
          .toLowerCase()
          .includes('already')
      ) {
        res.status(409).json({
          error: "You're already participating in this Secret Santa event!",
          code: 'DUPLICATE_NAME',
        });
        return;
      }
      handleError(res, err);
    }
  }
);

// Participant Hub
app.get('/api/p/:eventId/:participantToken', async (req, res) => {
  try {
    const data = isGasBridgeEnabled()
      ? await callGasBackend('getParticipantHub', {
          eventId: req.params.eventId,
          participantToken: req.params.participantToken,
        })
      : store.getParticipantHub(req.params.eventId, req.params.participantToken);
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

app.post(
  '/api/p/:eventId/:participantToken/vote',
  rateLimit('vote', 30, 60_000),
  async (req, res) => {
    try {
      const payload = {
        choice: req.body?.choice,
        suggestedMin:
          req.body?.suggestedMin !== undefined && req.body?.suggestedMin !== null
            ? Number(req.body.suggestedMin)
            : null,
        suggestedMax:
          req.body?.suggestedMax !== undefined && req.body?.suggestedMax !== null
            ? Number(req.body.suggestedMax)
            : null,
      };
      const data = isGasBridgeEnabled()
        ? await callGasBackend('submitBudgetVote', {
            eventId: req.params.eventId,
            participantToken: req.params.participantToken,
            ...payload,
          })
        : await store.submitBudgetVote(
            req.params.eventId,
            req.params.participantToken,
            payload
          );
      res.json(data);
    } catch (err) {
      handleError(res, err);
    }
  }
);

app.post('/api/p/:eventId/:participantToken/reveal-done', async (req, res) => {
  try {
    const data = isGasBridgeEnabled()
      ? await callGasBackend('markRevealDone', {
          eventId: req.params.eventId,
          participantToken: req.params.participantToken,
        })
      : await store.markRevealDone(
          req.params.eventId,
          req.params.participantToken
        );
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// Host Dashboard Operations
app.get('/api/host/events/:eventId', async (req, res) => {
  try {
    const hostToken = req.header('X-Host-Token') || undefined;
    const hostSessionEmail = extractHostSessionEmail(req);
    const data = isGasBridgeEnabled()
      ? await callGasBackend('getHostDashboard', {
          eventId: req.params.eventId,
          hostToken,
          hostSessionEmail,
        })
      : store.getHostDashboard(req.params.eventId, {
          hostToken,
          hostSessionEmail,
        });
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/host/events/:eventId/budget', async (req, res) => {
  try {
    const hostToken = req.header('X-Host-Token') || undefined;
    const hostSessionEmail = extractHostSessionEmail(req);
    const input = {
      finalMinBudget: Number(req.body?.finalMinBudget),
      finalMaxBudget: Number(req.body?.finalMaxBudget),
    };
    const data = isGasBridgeEnabled()
      ? await callGasBackend('finalizeBudget', {
          eventId: req.params.eventId,
          hostToken,
          hostSessionEmail,
          ...input,
        })
      : await store.finalizeBudget(
          req.params.eventId,
          { hostToken, hostSessionEmail },
          input
        );
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/host/events/:eventId/participation', async (req, res) => {
  try {
    const hostToken = req.header('X-Host-Token') || undefined;
    const hostSessionEmail = extractHostSessionEmail(req);
    const participate = Boolean(req.body?.participate);
    const result = isGasBridgeEnabled()
      ? await callGasBackend<{
          dashboard: unknown;
          hostParticipantToken: string | null;
        }>('setHostParticipation', {
          eventId: req.params.eventId,
          hostToken,
          hostSessionEmail,
          participate,
        })
      : await store.setHostParticipation(
          req.params.eventId,
          { hostToken, hostSessionEmail },
          participate
        );

    const normalizedEventId = req.params.eventId.trim().toUpperCase();
    res.json({
      dashboard: result.dashboard,
      hostParticipantPath: result.hostParticipantToken
        ? `/p/${encodeURIComponent(normalizedEventId)}/${encodeURIComponent(result.hostParticipantToken)}`
        : null,
    });
  } catch (err) {
    handleError(res, err);
  }
});

app.post(
  '/api/host/events/:eventId/draw',
  rateLimit('draw', 10, 60_000),
  async (req, res) => {
    try {
      const hostToken = req.header('X-Host-Token') || undefined;
      const hostSessionEmail = extractHostSessionEmail(req);
      const data = isGasBridgeEnabled()
        ? await callGasBackend('startDraw', {
            eventId: req.params.eventId,
            hostToken,
            hostSessionEmail,
          })
        : await store.startDraw(req.params.eventId, {
            hostToken,
            hostSessionEmail,
          });
      res.json(data);
    } catch (err) {
      handleError(res, err);
    }
  }
);

app.delete('/api/host/events/:eventId', async (req, res) => {
  try {
    const hostToken = req.header('X-Host-Token') || undefined;
    const hostSessionEmail = extractHostSessionEmail(req);
    if (isGasBridgeEnabled()) {
      await callGasBackend('deleteEvent', {
        eventId: req.params.eventId,
        hostToken,
        hostSessionEmail,
      });
    } else {
      await store.deleteEvent(req.params.eventId, {
        hostToken,
        hostSessionEmail,
      });
    }
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// Owner Analytics Endpoints
app.post(
  '/api/owner/setup',
  rateLimit('owner_auth', 10, 60_000),
  async (req, res) => {
    try {
      const passphrase = String(req.body?.passphrase || '');
      const ownerToken = await store.setupOwnerPassphrase(passphrase);
      res.json({ ok: true, ownerToken });
    } catch (err) {
      handleError(res, err);
    }
  }
);

app.post(
  '/api/owner/login',
  rateLimit('owner_auth', 10, 60_000),
  async (req, res) => {
    try {
      const passphrase = String(req.body?.passphrase || '');
      const ownerToken = store.verifyOwnerPassphrase(passphrase);
      res.json({ ok: true, ownerToken });
    } catch (err) {
      handleError(res, err);
    }
  }
);

app.get('/api/owner/analytics', async (req, res) => {
  try {
    requireOwnerBearer(req);
    const overview = isGasBridgeEnabled()
      ? await callGasBackend('getOwnerAnalytics', {})
      : store.getOwnerAnalyticsOverview();
    res.json(overview);
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/owner/gas-config', async (req, res) => {
  try {
    requireOwnerBearer(req);
    const sharedSecret = await store.getOrCreateGasSharedSecret();
    const effective = getEffectiveGasConfig();
    const gasCodePath = path.resolve(process.cwd(), 'gas', 'Code.gs');
    const appsScriptSource = fs.existsSync(gasCodePath)
      ? fs.readFileSync(gasCodePath, 'utf8')
      : '';

    res.json({
      connected: isGasBridgeEnabled(),
      gasUrl: effective.url || '',
      sharedSecret,
      appsScriptSource,
    });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/owner/gas-config', async (req, res) => {
  try {
    requireOwnerBearer(req);
    const gasUrl = String(req.body?.gasUrl || '').trim();
    if (!gasUrl) {
      await store.setConfigurationValue('GOOGLE_APPS_SCRIPT_URL', '');
      setRuntimeGasConfig(null, null);
      res.json({ ok: true, connected: false });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(gasUrl);
    } catch {
      throw new StoreError('Enter a valid Apps Script Web App URL.', 400);
    }

    if (
      parsed.protocol !== 'https:' ||
      (parsed.hostname !== 'script.google.com' &&
        parsed.hostname !== 'script.googleusercontent.com')
    ) {
      throw new StoreError(
        'URL must be an HTTPS Google Apps Script Web App URL (https://script.google.com/...).',
        400
      );
    }

    const sharedSecret = await store.getOrCreateGasSharedSecret();
    // Live-verify the deployed Apps Script backend and auto-initialize all 7 tabs
    await callGasBackend(
      'ping',
      {},
      { url: gasUrl, secret: sharedSecret }
    );

    await store.setConfigurationValue('GOOGLE_APPS_SCRIPT_URL', gasUrl);
    setRuntimeGasConfig(gasUrl, sharedSecret);

    res.json({ ok: true, connected: true });
  } catch (err) {
    handleError(res, err);
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Secret Santa server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
