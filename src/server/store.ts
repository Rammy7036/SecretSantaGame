import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  assertValidDerangement,
  deriveDefaultEventName,
  generateDerangement,
  isValidEmail,
  normalizeEmail,
  validateParticipantName,
} from '../shared/secretSantaCore';
import {
  ActivityLogRecord,
  AnalyticsDailyRecord,
  BudgetVoteChoice,
  BudgetVoteRecord,
  CentralSpreadsheetSchema,
  EventType,
  GameRecord,
  HostDashboardData,
  HostSessionUser,
  OwnerAnalyticsOverview,
  ParticipantHubData,
  ParticipantRecord,
  PublicEventSummary,
} from '../shared/types';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const EMPTY_SCHEMA: CentralSpreadsheetSchema = {
  Games: [],
  Participants: [],
  BudgetVotes: [],
  Assignments: [],
  ActivityLogs: [],
  Analytics: [],
  Configuration: [],
};

export class StoreError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'StoreError';
    this.status = status;
    this.code = code;
  }
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function generateSecureToken(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(24).toString('base64url')}`;
}

function generateEventId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `EVT-${suffix}`;
}

function hashPasswordScrypt(password: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return timingSafeHexEquals(derived, expectedHex);
}

export function signBearerToken(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyBearerToken<T extends Record<string, unknown>>(
  token: string
): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as T & { exp?: number };
    if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface PendingOtp {
  email: string;
  hash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

export class CentralSpreadsheetStore {
  private readonly filePath: string;
  private writeQueue: Promise<void> = Promise.resolve();
  private eventLocks = new Map<string, Promise<void>>();
  private pendingOtps = new Map<string, PendingOtp>();

  constructor(filePath?: string) {
    this.filePath =
      filePath ||
      path.resolve(process.cwd(), 'data', 'central-spreadsheet.json');
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      this.writeAtomicSync(EMPTY_SCHEMA);
    }
  }

  private readSchemaSync(): CentralSpreadsheetSchema {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CentralSpreadsheetSchema>;
      return {
        Games: Array.isArray(parsed.Games) ? parsed.Games : [],
        Participants: Array.isArray(parsed.Participants)
          ? parsed.Participants
          : [],
        BudgetVotes: Array.isArray(parsed.BudgetVotes)
          ? parsed.BudgetVotes
          : [],
        Assignments: Array.isArray(parsed.Assignments)
          ? parsed.Assignments
          : [],
        ActivityLogs: Array.isArray(parsed.ActivityLogs)
          ? parsed.ActivityLogs
          : [],
        Analytics: Array.isArray(parsed.Analytics) ? parsed.Analytics : [],
        Configuration: Array.isArray(parsed.Configuration)
          ? parsed.Configuration
          : [],
      };
    } catch {
      return structuredClone(EMPTY_SCHEMA);
    }
  }

  private writeAtomicSync(schema: CentralSpreadsheetSchema): void {
    const tmpPath = `${this.filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(schema, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private withWriteLock<T>(
    fn: (schema: CentralSpreadsheetSchema) => T | Promise<T>
  ): Promise<T> {
    const run = this.writeQueue.then(async () => {
      const schema = this.readSchemaSync();
      const result = await fn(schema);
      this.writeAtomicSync(schema);
      return result;
    });
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private withEventLock<T>(
    eventId: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const prev = this.eventLocks.get(eventId) || Promise.resolve();
    const next = prev.then(fn, fn);
    const cleanup = next.then(
      () => {
        if (this.eventLocks.get(eventId) === cleanup) {
          this.eventLocks.delete(eventId);
        }
      },
      () => {
        if (this.eventLocks.get(eventId) === cleanup) {
          this.eventLocks.delete(eventId);
        }
      }
    );
    this.eventLocks.set(eventId, cleanup);
    return next;
  }

  private getOrCreateAnalyticsBucket(
    schema: CentralSpreadsheetSchema,
    dateObj = new Date()
  ): AnalyticsDailyRecord {
    const periodKey = dateObj.toISOString().slice(0, 10);
    const monthKey = periodKey.slice(0, 7);
    let bucket = schema.Analytics.find((b) => b.periodKey === periodKey);
    if (!bucket) {
      bucket = {
        periodKey,
        monthKey,
        visitors: 0,
        uniqueVisitorHashes: [],
        eventsCreated: 0,
        participantsJoined: 0,
        drawsCompleted: 0,
      };
      schema.Analytics.push(bucket);
    }
    return bucket;
  }

  private addLog(
    schema: CentralSpreadsheetSchema,
    eventId: string,
    actorType: ActivityLogRecord['actorType'],
    action: string,
    detail: string
  ): void {
    schema.ActivityLogs.push({
      logId: `LOG-${crypto.randomBytes(6).toString('hex')}`,
      eventId,
      actorType,
      action,
      detail,
      createdAt: new Date().toISOString(),
    });
  }

  private toPublicSummary(
    schema: CentralSpreadsheetSchema,
    game: GameRecord
  ): PublicEventSummary {
    const participantCount = schema.Participants.filter(
      (p) => p.eventId === game.eventId
    ).length;

    return {
      eventId: game.eventId,
      eventName: game.eventName,
      eventType: game.eventType,
      description: game.description,
      exchangeDate: game.exchangeDate,
      currency: game.currency,
      suggestedMinBudget: game.suggestedMinBudget,
      suggestedMaxBudget: game.suggestedMaxBudget,
      finalMinBudget: game.finalMinBudget,
      finalMaxBudget: game.finalMaxBudget,
      budgetFinalized: game.budgetFinalized,
      hostName: game.hostName,
      status: game.status,
      participantCount,
      createdAt: game.createdAt,
    };
  }

  // Analytics Visit Tracking
  async recordVisit(visitorId: string): Promise<void> {
    const clean = visitorId.trim().slice(0, 128);
    if (!clean) return;
    const visitorHash = sha256(clean);
    await this.withWriteLock((schema) => {
      const bucket = this.getOrCreateAnalyticsBucket(schema);
      bucket.visitors += 1;
      if (!bucket.uniqueVisitorHashes.includes(visitorHash)) {
        bucket.uniqueVisitorHashes.push(visitorHash);
      }
    });
  }

  // Host OTP Management
  issueOtp(emailRaw: string): { code: string; expiresInMinutes: number } {
    if (!isValidEmail(emailRaw)) {
      throw new StoreError('Please enter a valid email address.', 400);
    }
    const email = normalizeEmail(emailRaw);
    const existing = this.pendingOtps.get(email);
    if (existing && Date.now() - existing.lastSentAt < 30_000) {
      throw new StoreError(
        'Please wait 30 seconds before requesting another verification code.',
        429,
        'RATE_LIMITED'
      );
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = sha256(`${salt}:${code}`);
    const expiresInMinutes = 10;
    this.pendingOtps.set(email, {
      email,
      hash,
      salt,
      expiresAt: Date.now() + expiresInMinutes * 60_000,
      attempts: 0,
      lastSentAt: Date.now(),
    });
    return { code, expiresInMinutes };
  }

  verifyOtp(emailRaw: string, codeRaw: string): HostSessionUser {
    const email = normalizeEmail(emailRaw);
    const pending = this.pendingOtps.get(email);
    if (!pending) {
      throw new StoreError(
        'No verification code found for this email. Request a new code.',
        400
      );
    }
    if (Date.now() > pending.expiresAt) {
      this.pendingOtps.delete(email);
      throw new StoreError(
        'Verification code expired. Please request a new code.',
        400
      );
    }
    pending.attempts += 1;
    if (pending.attempts > 5) {
      this.pendingOtps.delete(email);
      throw new StoreError(
        'Too many incorrect attempts. Please request a new verification code.',
        429
      );
    }
    const actualHash = sha256(`${pending.salt}:${codeRaw.trim()}`);
    if (!timingSafeHexEquals(actualHash, pending.hash)) {
      throw new StoreError('Incorrect verification code.', 401);
    }
    this.pendingOtps.delete(email);
    return this.createHostSession(email, email.split('@')[0], 'email_otp');
  }

  createHostSession(
    emailRaw: string,
    name: string,
    authMethod: 'google' | 'email_otp'
  ): HostSessionUser {
    const email = normalizeEmail(emailRaw);
    const token = signBearerToken({
      role: 'host',
      email,
      authMethod,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    return { email, name, authMethod, token };
  }

  // Event Creation
  async createEvent(input: {
    hostName: string;
    eventName?: string;
    eventType: EventType;
    description: string;
    exchangeDate: string;
    currency: string;
    suggestedMinBudget: number;
    suggestedMaxBudget: number;
    hostParticipates: boolean;
    authMethod: 'google' | 'email_otp' | 'guest';
    hostEmail: string | null;
  }): Promise<{
    event: PublicEventSummary;
    hostToken: string;
    hostParticipantToken: string | null;
  }> {
    const hostCheck = validateParticipantName(input.hostName);
    if (!hostCheck.valid) {
      throw new StoreError(hostCheck.error || 'Invalid host name.', 400);
    }
    const rawEventName = (input.eventName || '').trim();
    const eventName =
      rawEventName || deriveDefaultEventName(hostCheck.display, input.eventType);
    if (eventName.length < 2 || eventName.length > 120) {
      throw new StoreError(
        'Event name must be between 2 and 120 characters.',
        400
      );
    }
    if (!input.exchangeDate) {
      throw new StoreError('Exchange date is required.', 400);
    }
    if (
      !Number.isFinite(input.suggestedMinBudget) ||
      !Number.isFinite(input.suggestedMaxBudget) ||
      input.suggestedMinBudget < 0 ||
      input.suggestedMaxBudget < input.suggestedMinBudget
    ) {
      throw new StoreError('Invalid suggested gift budget range.', 400);
    }

    return this.withWriteLock((schema) => {
      let eventId = generateEventId();
      while (schema.Games.some((g) => g.eventId === eventId)) {
        eventId = generateEventId();
      }

      const hostToken = generateSecureToken('htok');
      const now = new Date().toISOString();

      const game: GameRecord = {
        eventId,
        eventName,
        eventType: input.eventType,
        description: input.description.trim().slice(0, 500),
        exchangeDate: input.exchangeDate,
        currency: (input.currency || 'USD').toUpperCase().slice(0, 6),
        suggestedMinBudget: input.suggestedMinBudget,
        suggestedMaxBudget: input.suggestedMaxBudget,
        finalMinBudget: null,
        finalMaxBudget: null,
        budgetFinalized: false,
        hostName: hostCheck.display,
        hostEmail: input.hostEmail ? normalizeEmail(input.hostEmail) : null,
        hostAuthMethod: input.authMethod,
        hostParticipates: Boolean(input.hostParticipates),
        hostTokenHash: sha256(hostToken),
        status: 'OPEN',
        drawnAt: null,
        createdAt: now,
        updatedAt: now,
      };

      schema.Games.push(game);

      let hostParticipantToken: string | null = null;
      const bucket = this.getOrCreateAnalyticsBucket(schema);
      bucket.eventsCreated += 1;

      if (game.hostParticipates) {
        hostParticipantToken = generateSecureToken('ptok');
        const hostParticipant: ParticipantRecord = {
          participantId: `PAR-${crypto.randomBytes(6).toString('hex')}`,
          eventId,
          fullName: hostCheck.display,
          normalizedName: hostCheck.normalized,
          isHost: true,
          participantTokenHash: sha256(hostParticipantToken),
          revealCompleted: false,
          revealCompletedAt: null,
          joinedAt: now,
        };
        schema.Participants.push(hostParticipant);
        bucket.participantsJoined += 1;
      }

      this.addLog(
        schema,
        eventId,
        'HOST',
        'EVENT_CREATED',
        `Event "${eventName}" created (${game.hostParticipates ? 'host participates' : 'organiser only'}).`
      );

      return {
        event: this.toPublicSummary(schema, game),
        hostToken,
        hostParticipantToken,
      };
    });
  }

  getPublicEvent(eventIdRaw: string): PublicEventSummary {
    const schema = this.readSchemaSync();
    const game = schema.Games.find(
      (g) => g.eventId.toUpperCase() === eventIdRaw.trim().toUpperCase()
    );
    if (!game) {
      throw new StoreError('Secret Santa event not found.', 404, 'NOT_FOUND');
    }
    return this.toPublicSummary(schema, game);
  }

  listHostEventsByEmail(emailRaw: string): Array<
    PublicEventSummary & {
      hostParticipates: boolean;
      hostAuthMethod: string;
      drawnAt: string | null;
    }
  > {
    const email = normalizeEmail(emailRaw);
    const schema = this.readSchemaSync();
    return schema.Games.filter((g) => g.hostEmail === email)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((g) => ({
        ...this.toPublicSummary(schema, g),
        hostParticipates: g.hostParticipates,
        hostAuthMethod: g.hostAuthMethod,
        drawnAt: g.drawnAt,
      }));
  }

  // Participant Join
  async joinEvent(
    eventIdRaw: string,
    fullNameRaw: string
  ): Promise<{
    participant: {
      participantId: string;
      fullName: string;
      joinedAt: string;
    };
    participantToken: string;
    event: PublicEventSummary;
  }> {
    const nameCheck = validateParticipantName(fullNameRaw);
    if (!nameCheck.valid) {
      throw new StoreError(nameCheck.error || 'Invalid full name.', 400);
    }

    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const game = schema.Games.find(
          (g) => g.eventId.toUpperCase() === eventIdUpper
        );
        if (!game) {
          throw new StoreError('Secret Santa event not found.', 404, 'NOT_FOUND');
        }
        if (game.status !== 'OPEN') {
          throw new StoreError(
            'Registration is closed because the draw has already completed.',
            409,
            'EVENT_LOCKED'
          );
        }

        const duplicate = schema.Participants.find(
          (p) =>
            p.eventId === game.eventId &&
            p.normalizedName === nameCheck.normalized
        );
        if (duplicate) {
          throw new StoreError(
            "You're already participating in this Secret Santa event!",
            409,
            'DUPLICATE_NAME'
          );
        }

        const participantToken = generateSecureToken('ptok');
        const now = new Date().toISOString();
        const participant: ParticipantRecord = {
          participantId: `PAR-${crypto.randomBytes(6).toString('hex')}`,
          eventId: game.eventId,
          fullName: nameCheck.display,
          normalizedName: nameCheck.normalized,
          isHost: false,
          participantTokenHash: sha256(participantToken),
          revealCompleted: false,
          revealCompletedAt: null,
          joinedAt: now,
        };

        schema.Participants.push(participant);

        const bucket = this.getOrCreateAnalyticsBucket(schema);
        bucket.participantsJoined += 1;

        this.addLog(
          schema,
          game.eventId,
          'PARTICIPANT',
          'PARTICIPANT_JOINED',
          `${participant.fullName} joined the event.`
        );

        return {
          participant: {
            participantId: participant.participantId,
            fullName: participant.fullName,
            joinedAt: participant.joinedAt,
          },
          participantToken,
          event: this.toPublicSummary(schema, game),
        };
      })
    );
  }

  private findAuthorizedParticipant(
    schema: CentralSpreadsheetSchema,
    eventIdRaw: string,
    participantToken: string
  ): { game: GameRecord; participant: ParticipantRecord } {
    const game = schema.Games.find(
      (g) => g.eventId.toUpperCase() === eventIdRaw.trim().toUpperCase()
    );
    if (!game) {
      throw new StoreError('Event not found.', 404, 'NOT_FOUND');
    }
    const tokenHash = sha256(participantToken);
    const participant = schema.Participants.find(
      (p) =>
        p.eventId === game.eventId &&
        timingSafeHexEquals(p.participantTokenHash, tokenHash)
    );
    if (!participant) {
      throw new StoreError(
        'Invalid or unauthorized participant link.',
        403,
        'FORBIDDEN'
      );
    }
    return { game, participant };
  }

  private buildParticipantHubData(
    schema: CentralSpreadsheetSchema,
    game: GameRecord,
    participant: ParticipantRecord
  ): ParticipantHubData {
    const participants = schema.Participants.filter(
      (p) => p.eventId === game.eventId
    );
    const votes = schema.BudgetVotes.filter((v) => v.eventId === game.eventId);
    const voteMap = new Map(votes.map((v) => [v.participantId, v]));
    const vote = voteMap.get(participant.participantId) || null;

    let acceptCount = 0;
    let suggestCount = 0;
    let skipCount = 0;
    const suggestions: Array<{ suggestedMin: number; suggestedMax: number }> = [];

    for (const p of participants) {
      const v = voteMap.get(p.participantId);
      if (!v) continue;
      if (v.choice === 'ACCEPT') acceptCount += 1;
      else if (v.choice === 'SKIP') skipCount += 1;
      else if (v.choice === 'SUGGEST') {
        suggestCount += 1;
        if (v.suggestedMin !== null && v.suggestedMax !== null) {
          suggestions.push({
            suggestedMin: v.suggestedMin,
            suggestedMax: v.suggestedMax,
          });
        }
      }
    }

    let assignment: ParticipantHubData['assignment'] = null;
    if (game.status === 'DRAWN') {
      const record = schema.Assignments.find(
        (a) =>
          a.eventId === game.eventId && a.giverId === participant.participantId
      );
      if (record) {
        const recipient = participants.find(
          (p) => p.participantId === record.recipientId
        );
        if (recipient) {
          assignment = {
            recipientName: recipient.fullName,
            drawnAt: game.drawnAt || record.createdAt,
          };
        }
      }
    }

    return {
      event: this.toPublicSummary(schema, game),
      participant: {
        participantId: participant.participantId,
        fullName: participant.fullName,
        isHost: participant.isHost,
        revealCompleted: participant.revealCompleted,
        revealCompletedAt: participant.revealCompletedAt,
        joinedAt: participant.joinedAt,
      },
      myVote: vote
        ? {
            choice: vote.choice,
            suggestedMin: vote.suggestedMin,
            suggestedMax: vote.suggestedMax,
            votedAt: vote.votedAt,
          }
        : null,
      budgetSummary: {
        totalParticipants: participants.length,
        votedCount: acceptCount + suggestCount + skipCount,
        acceptCount,
        suggestCount,
        skipCount,
        pendingCount: Math.max(
          0,
          participants.length - (acceptCount + suggestCount + skipCount)
        ),
        suggestions,
      },
      assignment,
    };
  }

  getParticipantHub(
    eventIdRaw: string,
    participantToken: string
  ): ParticipantHubData {
    const schema = this.readSchemaSync();
    const { game, participant } = this.findAuthorizedParticipant(
      schema,
      eventIdRaw,
      participantToken
    );
    return this.buildParticipantHubData(schema, game, participant);
  }

  async submitBudgetVote(
    eventIdRaw: string,
    participantToken: string,
    input: {
      choice: BudgetVoteChoice;
      suggestedMin?: number | null;
      suggestedMax?: number | null;
    }
  ): Promise<ParticipantHubData> {
    if (!['ACCEPT', 'SUGGEST', 'SKIP'].includes(input.choice)) {
      throw new StoreError('Invalid budget vote choice.', 400);
    }
    if (input.choice === 'SUGGEST') {
      if (
        typeof input.suggestedMin !== 'number' ||
        typeof input.suggestedMax !== 'number' ||
        !Number.isFinite(input.suggestedMin) ||
        !Number.isFinite(input.suggestedMax) ||
        input.suggestedMin < 0 ||
        input.suggestedMax < input.suggestedMin
      ) {
        throw new StoreError('Invalid suggested budget range.', 400);
      }
    }

    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const { game, participant } = this.findAuthorizedParticipant(
          schema,
          eventIdUpper,
          participantToken
        );
        if (game.status !== 'OPEN') {
          throw new StoreError(
            'Budget voting is closed because the draw has completed.',
            409
          );
        }

        const now = new Date().toISOString();
        const existing = schema.BudgetVotes.find(
          (v) =>
            v.eventId === game.eventId &&
            v.participantId === participant.participantId
        );

        const minVal =
          input.choice === 'SUGGEST' ? (input.suggestedMin ?? null) : null;
        const maxVal =
          input.choice === 'SUGGEST' ? (input.suggestedMax ?? null) : null;

        if (existing) {
          existing.choice = input.choice;
          existing.suggestedMin = minVal;
          existing.suggestedMax = maxVal;
          existing.votedAt = now;
        } else {
          const vote: BudgetVoteRecord = {
            voteId: `VOTE-${crypto.randomBytes(6).toString('hex')}`,
            eventId: game.eventId,
            participantId: participant.participantId,
            choice: input.choice,
            suggestedMin: minVal,
            suggestedMax: maxVal,
            votedAt: now,
          };
          schema.BudgetVotes.push(vote);
        }

        this.addLog(
          schema,
          game.eventId,
          'PARTICIPANT',
          'BUDGET_VOTE',
          `${participant.fullName} voted ${input.choice}.`
        );

        return this.buildParticipantHubData(schema, game, participant);
      })
    );
  }

  async markRevealDone(
    eventIdRaw: string,
    participantToken: string
  ): Promise<ParticipantHubData> {
    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const { game, participant } = this.findAuthorizedParticipant(
          schema,
          eventIdUpper,
          participantToken
        );
        if (game.status !== 'DRAWN') {
          throw new StoreError(
            'Cannot confirm reveal before the draw completes.',
            409
          );
        }

        if (!participant.revealCompleted) {
          participant.revealCompleted = true;
          participant.revealCompletedAt = new Date().toISOString();
          this.addLog(
            schema,
            game.eventId,
            'PARTICIPANT',
            'REVEAL_DONE',
            `${participant.fullName} confirmed viewing their Secret Santa match.`
          );
        }

        return this.buildParticipantHubData(schema, game, participant);
      })
    );
  }

  // Host Authorization & Operations
  private authorizeHost(
    schema: CentralSpreadsheetSchema,
    eventIdRaw: string,
    auth: { hostToken?: string; hostSessionEmail?: string | null }
  ): GameRecord {
    const game = schema.Games.find(
      (g) => g.eventId.toUpperCase() === eventIdRaw.trim().toUpperCase()
    );
    if (!game) {
      throw new StoreError('Secret Santa event not found.', 404, 'NOT_FOUND');
    }

    const tokenMatches =
      Boolean(auth.hostToken) &&
      timingSafeHexEquals(sha256(auth.hostToken!), game.hostTokenHash);

    const emailMatches =
      Boolean(auth.hostSessionEmail) &&
      Boolean(game.hostEmail) &&
      normalizeEmail(auth.hostSessionEmail!) === game.hostEmail;

    if (!tokenMatches && !emailMatches) {
      throw new StoreError(
        'Host authorization required. Use your private host management link or sign in with the host email.',
        403,
        'FORBIDDEN'
      );
    }

    return game;
  }

  private buildHostDashboardData(
    schema: CentralSpreadsheetSchema,
    game: GameRecord
  ): HostDashboardData {
    const participants = schema.Participants.filter(
      (p) => p.eventId === game.eventId
    );
    const votes = schema.BudgetVotes.filter((v) => v.eventId === game.eventId);
    const voteMap = new Map(votes.map((v) => [v.participantId, v]));
    const participantMap = new Map(
      participants.map((p) => [p.participantId, p])
    );

    let acceptCount = 0;
    let suggestCount = 0;
    let skipCount = 0;
    const suggestions: HostDashboardData['budgetSummary']['suggestions'] = [];

    for (const p of participants) {
      const v = voteMap.get(p.participantId);
      if (!v) continue;
      if (v.choice === 'ACCEPT') acceptCount += 1;
      if (v.choice === 'SKIP') skipCount += 1;
      if (v.choice === 'SUGGEST') {
        suggestCount += 1;
        if (v.suggestedMin !== null && v.suggestedMax !== null) {
          suggestions.push({
            participantName: p.fullName,
            suggestedMin: v.suggestedMin,
            suggestedMax: v.suggestedMax,
          });
        }
      }
    }

    const assignments = schema.Assignments.filter(
      (a) => a.eventId === game.eventId
    ).map((a) => {
      const giver = participantMap.get(a.giverId);
      const recipient = participantMap.get(a.recipientId);
      return {
        giverId: a.giverId,
        giverName: giver?.fullName || 'Unknown',
        recipientId: a.recipientId,
        recipientName: recipient?.fullName || 'Unknown',
        revealCompleted: Boolean(giver?.revealCompleted),
        revealCompletedAt: giver?.revealCompletedAt || null,
      };
    });

    const recentLogs = schema.ActivityLogs.filter(
      (l) => l.eventId === game.eventId
    )
      .slice(-25)
      .reverse();

    return {
      event: {
        ...this.toPublicSummary(schema, game),
        hostEmail: game.hostEmail,
        hostAuthMethod: game.hostAuthMethod,
        hostParticipates: game.hostParticipates,
        drawnAt: game.drawnAt,
      },
      participants: participants.map((p) => {
        const v = voteMap.get(p.participantId) || null;
        return {
          participantId: p.participantId,
          fullName: p.fullName,
          isHost: p.isHost,
          revealCompleted: p.revealCompleted,
          revealCompletedAt: p.revealCompletedAt,
          joinedAt: p.joinedAt,
          vote: v
            ? {
                choice: v.choice,
                suggestedMin: v.suggestedMin,
                suggestedMax: v.suggestedMax,
                votedAt: v.votedAt,
              }
            : null,
        };
      }),
      budgetSummary: {
        totalParticipants: participants.length,
        votedCount: acceptCount + suggestCount + skipCount,
        acceptCount,
        suggestCount,
        skipCount,
        pendingCount: Math.max(
          0,
          participants.length - (acceptCount + suggestCount + skipCount)
        ),
        suggestions,
      },
      assignments,
      recentLogs,
    };
  }

  getHostDashboard(
    eventIdRaw: string,
    auth: { hostToken?: string; hostSessionEmail?: string | null }
  ): HostDashboardData {
    const schema = this.readSchemaSync();
    const game = this.authorizeHost(schema, eventIdRaw, auth);
    return this.buildHostDashboardData(schema, game);
  }

  async finalizeBudget(
    eventIdRaw: string,
    auth: { hostToken?: string; hostSessionEmail?: string | null },
    input: { finalMinBudget: number; finalMaxBudget: number }
  ): Promise<HostDashboardData> {
    if (
      !Number.isFinite(input.finalMinBudget) ||
      !Number.isFinite(input.finalMaxBudget) ||
      input.finalMinBudget < 0 ||
      input.finalMaxBudget < input.finalMinBudget
    ) {
      throw new StoreError('Invalid final budget range.', 400);
    }

    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const game = this.authorizeHost(schema, eventIdUpper, auth);
        if (game.status !== 'OPEN') {
          throw new StoreError(
            'Budget cannot be modified after the draw has completed.',
            409
          );
        }
        game.finalMinBudget = input.finalMinBudget;
        game.finalMaxBudget = input.finalMaxBudget;
        game.budgetFinalized = true;
        game.updatedAt = new Date().toISOString();

        this.addLog(
          schema,
          game.eventId,
          'HOST',
          'BUDGET_FINALIZED',
          `Final budget set to ${game.currency} ${game.finalMinBudget}-${game.finalMaxBudget}.`
        );

        return this.buildHostDashboardData(schema, game);
      })
    );
  }

  async setHostParticipation(
    eventIdRaw: string,
    auth: { hostToken?: string; hostSessionEmail?: string | null },
    participate: boolean
  ): Promise<{ dashboard: HostDashboardData; hostParticipantToken: string | null }> {
    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const game = this.authorizeHost(schema, eventIdUpper, auth);
        const existingHostParticipant = schema.Participants.find(
          (p) => p.eventId === game.eventId && p.isHost
        );

        // After draw completes, membership cannot change, but a participating host
        // can still request/open a fresh private participant link for their own reveal.
        if (game.status !== 'OPEN') {
          if (participate && game.hostParticipates && existingHostParticipant) {
            const refreshedToken = generateSecureToken('ptok');
            existingHostParticipant.participantTokenHash = sha256(refreshedToken);
            game.updatedAt = new Date().toISOString();
            return {
              dashboard: this.buildHostDashboardData(schema, game),
              hostParticipantToken: refreshedToken,
            };
          }
          throw new StoreError(
            'Host participation cannot be changed after the draw has completed.',
            409,
            'EVENT_LOCKED'
          );
        }

        const now = new Date().toISOString();

        if (participate) {
          const hostNameCheck = validateParticipantName(game.hostName);
          if (existingHostParticipant) {
            const refreshedToken = generateSecureToken('ptok');
            existingHostParticipant.participantTokenHash = sha256(refreshedToken);
            game.hostParticipates = true;
            game.updatedAt = now;
            return {
              dashboard: this.buildHostDashboardData(schema, game),
              hostParticipantToken: refreshedToken,
            };
          }

          const duplicate = schema.Participants.find(
            (p) =>
              p.eventId === game.eventId &&
              p.normalizedName === hostNameCheck.normalized
          );
          if (duplicate) {
            throw new StoreError(
              `A participant named "${duplicate.fullName}" has already joined. Duplicate participant names are not allowed.`,
              409,
              'DUPLICATE_NAME'
            );
          }

          const token = generateSecureToken('ptok');
          const hostParticipant: ParticipantRecord = {
            participantId: `PAR-${crypto.randomBytes(6).toString('hex')}`,
            eventId: game.eventId,
            fullName: hostNameCheck.display,
            normalizedName: hostNameCheck.normalized,
            isHost: true,
            participantTokenHash: sha256(token),
            revealCompleted: false,
            revealCompletedAt: null,
            joinedAt: now,
          };
          schema.Participants.push(hostParticipant);
          game.hostParticipates = true;
          game.updatedAt = now;

          const bucket = this.getOrCreateAnalyticsBucket(schema);
          bucket.participantsJoined += 1;

          this.addLog(
            schema,
            game.eventId,
            'HOST',
            'HOST_PARTICIPATION',
            `${hostNameCheck.display} joined the Secret Santa draw as host participant.`
          );

          return {
            dashboard: this.buildHostDashboardData(schema, game),
            hostParticipantToken: token,
          };
        }

        // Organise-only (participate = false)
        if (existingHostParticipant) {
          schema.Participants = schema.Participants.filter(
            (p) =>
              !(
                p.eventId === game.eventId &&
                p.participantId === existingHostParticipant.participantId
              )
          );
          schema.BudgetVotes = schema.BudgetVotes.filter(
            (v) =>
              !(
                v.eventId === game.eventId &&
                v.participantId === existingHostParticipant.participantId
              )
          );
          this.addLog(
            schema,
            game.eventId,
            'HOST',
            'HOST_PARTICIPATION',
            `${game.hostName} switched to organise-only mode.`
          );
        }

        game.hostParticipates = false;
        game.updatedAt = now;
        return {
          dashboard: this.buildHostDashboardData(schema, game),
          hostParticipantToken: null,
        };
      })
    );
  }

  async startDraw(
    eventIdRaw: string,
    auth: { hostToken?: string; hostSessionEmail?: string | null }
  ): Promise<HostDashboardData> {
    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const game = this.authorizeHost(schema, eventIdUpper, auth);
        if (game.status !== 'OPEN') {
          throw new StoreError(
            'Secret Santa draw has already been completed and locked.',
            409,
            'ALREADY_DRAWN'
          );
        }

        const participants = schema.Participants.filter(
          (p) => p.eventId === game.eventId
        );
        if (participants.length < 3) {
          throw new StoreError(
            'At least 3 participants are required before starting the draw.',
            400,
            'TOO_FEW_PARTICIPANTS'
          );
        }

        const participantIds = participants.map((p) => p.participantId);
        // Cryptographically secure uniform float [0, 1)
        const secureRandom = () => crypto.randomInt(0, 0x100000000) / 0x100000000;
        const pairs = generateDerangement(participantIds, secureRandom);
        assertValidDerangement(participantIds, pairs);

        const now = new Date().toISOString();
        if (!game.budgetFinalized) {
          game.finalMinBudget = game.suggestedMinBudget;
          game.finalMaxBudget = game.suggestedMaxBudget;
          game.budgetFinalized = true;
        }

        for (const pair of pairs) {
          schema.Assignments.push({
            assignmentId: `ASN-${crypto.randomBytes(6).toString('hex')}`,
            eventId: game.eventId,
            giverId: pair.giverId,
            recipientId: pair.recipientId,
            createdAt: now,
          });
        }

        game.status = 'DRAWN';
        game.drawnAt = now;
        game.updatedAt = now;

        const bucket = this.getOrCreateAnalyticsBucket(schema);
        bucket.drawsCompleted += 1;

        this.addLog(
          schema,
          game.eventId,
          'HOST',
          'DRAW_COMPLETED',
          `Atomic draw completed for ${participants.length} participants.`
        );

        return this.buildHostDashboardData(schema, game);
      })
    );
  }

  async deleteEvent(
    eventIdRaw: string,
    auth: { hostToken?: string; hostSessionEmail?: string | null }
  ): Promise<void> {
    const eventIdUpper = eventIdRaw.trim().toUpperCase();
    return this.withEventLock(eventIdUpper, () =>
      this.withWriteLock((schema) => {
        const game = this.authorizeHost(schema, eventIdUpper, auth);
        const targetId = game.eventId;

        schema.Games = schema.Games.filter((g) => g.eventId !== targetId);
        schema.Participants = schema.Participants.filter(
          (p) => p.eventId !== targetId
        );
        schema.BudgetVotes = schema.BudgetVotes.filter(
          (v) => v.eventId !== targetId
        );
        schema.Assignments = schema.Assignments.filter(
          (a) => a.eventId !== targetId
        );
        schema.ActivityLogs = schema.ActivityLogs.filter(
          (l) => l.eventId !== targetId
        );
      })
    );
  }

  // Owner Analytics Security & Aggregation
  isOwnerSetupRequired(): boolean {
    if (process.env.OWNER_ANALYTICS_KEY?.trim()) {
      return false;
    }
    const schema = this.readSchemaSync();
    return !schema.Configuration.some((c) => c.key === 'OWNER_PASSPHRASE_HASH');
  }

  async setupOwnerPassphrase(passphrase: string): Promise<string> {
    if (process.env.OWNER_ANALYTICS_KEY?.trim()) {
      throw new StoreError(
        'Owner passphrase is already configured via environment variables.',
        409
      );
    }
    if (passphrase.length < 8) {
      throw new StoreError(
        'Owner passphrase must be at least 8 characters long.',
        400
      );
    }

    await this.withWriteLock((schema) => {
      const existing = schema.Configuration.find(
        (c) => c.key === 'OWNER_PASSPHRASE_HASH'
      );
      if (existing) {
        throw new StoreError('Owner passphrase has already been claimed.', 409);
      }
      schema.Configuration.push({
        key: 'OWNER_PASSPHRASE_HASH',
        value: hashPasswordScrypt(passphrase),
        updatedAt: new Date().toISOString(),
      });
    });

    return signBearerToken({
      role: 'owner',
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
  }

  verifyOwnerPassphrase(passphrase: string): string {
    const envKey = process.env.OWNER_ANALYTICS_KEY?.trim();
    if (envKey) {
      const a = sha256(passphrase);
      const b = sha256(envKey);
      if (!timingSafeHexEquals(a, b)) {
        throw new StoreError('Incorrect owner passphrase.', 401);
      }
      return signBearerToken({
        role: 'owner',
        exp: Date.now() + 24 * 60 * 60 * 1000,
      });
    }

    const schema = this.readSchemaSync();
    const record = schema.Configuration.find(
      (c) => c.key === 'OWNER_PASSPHRASE_HASH'
    );
    if (!record) {
      throw new StoreError('Owner passphrase has not been set up yet.', 400);
    }
    if (!verifyPasswordScrypt(passphrase, record.value)) {
      throw new StoreError('Incorrect owner passphrase.', 401);
    }

    return signBearerToken({
      role: 'owner',
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
  }

  getConfigurationValue(key: string): string | null {
    const schema = this.readSchemaSync();
    const found = schema.Configuration.find((c) => c.key === key);
    return found ? found.value : null;
  }

  async setConfigurationValue(key: string, value: string): Promise<void> {
    await this.withWriteLock((schema) => {
      const now = new Date().toISOString();
      const existing = schema.Configuration.find((c) => c.key === key);
      if (existing) {
        existing.value = value;
        existing.updatedAt = now;
      } else {
        schema.Configuration.push({ key, value, updatedAt: now });
      }
    });
  }

  async getOrCreateGasSharedSecret(): Promise<string> {
    const envSecret = process.env.GAS_SHARED_SECRET?.trim();
    if (envSecret) return envSecret;

    const existing = this.getConfigurationValue('GAS_SHARED_SECRET');
    if (existing) return existing;

    const generated = crypto.randomBytes(24).toString('base64url');
    await this.setConfigurationValue('GAS_SHARED_SECRET', generated);
    return generated;
  }

  getOwnerAnalyticsOverview(): OwnerAnalyticsOverview {
    const schema = this.readSchemaSync();
    const globalUniqueSet = new Set<string>();
    let totalVisitors = 0;
    let totalEventsCreated = 0;
    let totalParticipantsJoined = 0;
    let totalDrawsCompleted = 0;

    const monthlyMap = new Map<
      string,
      {
        visitors: number;
        uniqueSet: Set<string>;
        eventsCreated: number;
        participantsJoined: number;
        drawsCompleted: number;
      }
    >();

    const daily = [...schema.Analytics]
      .sort((a, b) => b.periodKey.localeCompare(a.periodKey))
      .map((row) => {
        totalVisitors += row.visitors;
        totalEventsCreated += row.eventsCreated;
        totalParticipantsJoined += row.participantsJoined;
        totalDrawsCompleted += row.drawsCompleted;

        row.uniqueVisitorHashes.forEach((h) => globalUniqueSet.add(h));

        let m = monthlyMap.get(row.monthKey);
        if (!m) {
          m = {
            visitors: 0,
            uniqueSet: new Set<string>(),
            eventsCreated: 0,
            participantsJoined: 0,
            drawsCompleted: 0,
          };
          monthlyMap.set(row.monthKey, m);
        }
        m.visitors += row.visitors;
        m.eventsCreated += row.eventsCreated;
        m.participantsJoined += row.participantsJoined;
        m.drawsCompleted += row.drawsCompleted;
        row.uniqueVisitorHashes.forEach((h) => m!.uniqueSet.add(h));

        return {
          date: row.periodKey,
          visitors: row.visitors,
          uniqueVisitors: row.uniqueVisitorHashes.length,
          eventsCreated: row.eventsCreated,
          participantsJoined: row.participantsJoined,
          drawsCompleted: row.drawsCompleted,
        };
      });

    const monthly = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, m]) => ({
        month,
        visitors: m.visitors,
        uniqueVisitors: m.uniqueSet.size,
        eventsCreated: m.eventsCreated,
        participantsJoined: m.participantsJoined,
        drawsCompleted: m.drawsCompleted,
      }));

    return {
      totals: {
        visitors: totalVisitors,
        uniqueVisitors: globalUniqueSet.size,
        eventsCreated: Math.max(totalEventsCreated, schema.Games.length),
        activeEvents: schema.Games.length,
        completedDraws: Math.max(
          totalDrawsCompleted,
          schema.Games.filter((g) => g.status === 'DRAWN').length
        ),
        participantsJoined: Math.max(
          totalParticipantsJoined,
          schema.Participants.length
        ),
      },
      daily,
      monthly,
    };
  }
}
