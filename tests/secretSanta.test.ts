import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createEvent } from '../src/lib/api';
import { CentralSpreadsheetStore, StoreError } from '../src/server/store';
import {
  assertValidDerangement,
  deriveDefaultEventName,
  formatBudgetRange,
  generateDerangement,
  getRevealCopy,
  normalizeParticipantName,
} from '../src/shared/secretSantaCore';

describe('Secret Santa Core Logic & Store Integration', () => {
  let tmpDir: string;
  let store: CentralSpreadsheetStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-santa-test-'));
    store = new CentralSpreadsheetStore(path.join(tmpDir, 'central.json'));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('normalizes names and blocks case-insensitive/whitespace duplicates', async () => {
    expect(normalizeParticipantName('  Alice   Smith  ')).toEqual({
      display: 'Alice Smith',
      normalized: 'alice smith',
    });

    const created = await store.createEvent({
      hostName: 'Clara Vance',
      eventName: 'Winter Test',
      eventType: 'Friends',
      description: '',
      exchangeDate: '2026-12-24',
      currency: 'USD',
      suggestedMinBudget: 20,
      suggestedMaxBudget: 40,
      hostParticipates: false,
      authMethod: 'guest',
      hostEmail: null,
    });

    await store.joinEvent(created.event.eventId, '  Jordan   Lee ');

    await expect(
      store.joinEvent(created.event.eventId, 'jordan lee')
    ).rejects.toMatchObject({
      status: 409,
      code: 'DUPLICATE_NAME',
      message: "You're already participating in this Secret Santa event!",
    });
  });

  it('supports host participation vs organise-only mode', async () => {
    const participating = await store.createEvent({
      hostName: 'Host One',
      eventName: 'Participating Event',
      eventType: 'Family',
      description: '',
      exchangeDate: '2026-12-25',
      currency: 'USD',
      suggestedMinBudget: 25,
      suggestedMaxBudget: 50,
      hostParticipates: true,
      authMethod: 'guest',
      hostEmail: null,
    });
    expect(participating.event.participantCount).toBe(1);
    expect(participating.hostParticipantToken).toBeTruthy();

    const orgOnly = await store.createEvent({
      hostName: 'Host Two',
      eventName: 'Organiser Only Event',
      eventType: 'Office / Team',
      description: '',
      exchangeDate: '2026-12-25',
      currency: 'USD',
      suggestedMinBudget: 25,
      suggestedMaxBudget: 50,
      hostParticipates: false,
      authMethod: 'guest',
      hostEmail: null,
    });
    expect(orgOnly.event.participantCount).toBe(0);
    expect(orgOnly.hostParticipantToken).toBeNull();
  });

  it('allows budget voting and lets host finalize even with non-responses', async () => {
    const created = await store.createEvent({
      hostName: 'Clara',
      eventName: 'Budget Vote Test',
      eventType: 'Friends',
      description: '',
      exchangeDate: '2026-12-24',
      currency: 'USD',
      suggestedMinBudget: 20,
      suggestedMaxBudget: 40,
      hostParticipates: true,
      authMethod: 'guest',
      hostEmail: null,
    });

    const p2 = await store.joinEvent(created.event.eventId, 'Bob');
    const p3 = await store.joinEvent(created.event.eventId, 'Charlie');
    // p4 joins and intentionally does NOT vote
    await store.joinEvent(created.event.eventId, 'Diana');

    await store.submitBudgetVote(created.event.eventId, p2.participantToken, {
      choice: 'ACCEPT',
    });
    await store.submitBudgetVote(created.event.eventId, p3.participantToken, {
      choice: 'SUGGEST',
      suggestedMin: 15,
      suggestedMax: 30,
    });

    const finalized = await store.finalizeBudget(
      created.event.eventId,
      { hostToken: created.hostToken },
      { finalMinBudget: 15, finalMaxBudget: 35 }
    );

    expect(finalized.event.budgetFinalized).toBe(true);
    expect(finalized.event.finalMinBudget).toBe(15);
    expect(finalized.event.finalMaxBudget).toBe(35);
    expect(finalized.budgetSummary.pendingCount).toBe(2); // Host + Diana
  });

  it.each([3, 4, 5, 10, 20, 50])(
    'generates valid derangements with zero self-matches for %i participants',
    async (count) => {
      const ids = Array.from({ length: count }, (_, idx) => `P-${idx + 1}`);
      for (let run = 0; run < 10; run++) {
        const pairs = generateDerangement(ids);
        assertValidDerangement(ids, pairs);
        const recipients = new Set(pairs.map((p) => p.recipientId));
        expect(recipients.size).toBe(count);
        for (const pair of pairs) {
          expect(pair.giverId).not.toBe(pair.recipientId);
        }
      }
    }
  );

  it('runs end-to-end atomic draw for 10 participants and enforces access control', async () => {
    const created = await store.createEvent({
      hostName: 'Host Person',
      eventName: 'Office Party',
      eventType: 'Office / Team',
      description: 'Bring a wrapped gift',
      exchangeDate: '2026-12-23',
      currency: 'USD',
      suggestedMinBudget: 25,
      suggestedMaxBudget: 40,
      hostParticipates: true,
      authMethod: 'email_otp',
      hostEmail: 'host@example.com',
    });

    const tokens: string[] = [created.hostParticipantToken!];
    for (let i = 1; i <= 9; i++) {
      const joined = await store.joinEvent(
        created.event.eventId,
        `Participant ${i}`
      );
      tokens.push(joined.participantToken);
    }

    // Too few participants check on a tiny event
    const tiny = await store.createEvent({
      hostName: 'Small Host',
      eventName: 'Tiny',
      eventType: 'Friends',
      description: '',
      exchangeDate: '2026-12-23',
      currency: 'USD',
      suggestedMinBudget: 10,
      suggestedMaxBudget: 20,
      hostParticipates: true,
      authMethod: 'guest',
      hostEmail: null,
    });
    await store.joinEvent(tiny.event.eventId, 'Second');
    await expect(
      store.startDraw(tiny.event.eventId, { hostToken: tiny.hostToken })
    ).rejects.toBeInstanceOf(StoreError);

    // Wrong host token rejected
    expect(() =>
      store.getHostDashboard(created.event.eventId, {
        hostToken: 'htok_wrong',
      })
    ).toThrow(StoreError);

    // Matching verified host email works seamlessly regardless of token
    const hostEvents = store.listHostEventsByEmail('HOST@example.com');
    expect(hostEvents).toHaveLength(1);
    expect(hostEvents[0].eventId).toBe(created.event.eventId);

    // Atomic draw
    const drawn = await store.startDraw(created.event.eventId, {
      hostSessionEmail: 'host@example.com',
    });
    expect(drawn.event.status).toBe('DRAWN');
    expect(drawn.assignments).toHaveLength(10);

    // Re-draw blocked
    await expect(
      store.startDraw(created.event.eventId, { hostToken: created.hostToken })
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_DRAWN' });

    // Post-draw join blocked
    await expect(
      store.joinEvent(created.event.eventId, 'Late Comer')
    ).rejects.toMatchObject({ status: 409, code: 'EVENT_LOCKED' });

    // Each participant sees ONLY their own single recipient
    const seenRecipients = new Set<string>();
    for (const token of tokens) {
      const hub = store.getParticipantHub(created.event.eventId, token);
      expect(hub.assignment).not.toBeNull();
      expect(hub.assignment!.recipientName).not.toBe(hub.participant.fullName);
      seenRecipients.add(hub.assignment!.recipientName);
      expect((hub as unknown as Record<string, unknown>).assignments).toBeUndefined();
    }
    expect(seenRecipients.size).toBe(10);

    // Reveal done tracking & idempotency
    const afterDone = await store.markRevealDone(
      created.event.eventId,
      tokens[0]
    );
    expect(afterDone.participant.revealCompleted).toBe(true);
    const firstConfirmedAt = afterDone.participant.revealCompletedAt;
    const afterDuplicateDone = await store.markRevealDone(
      created.event.eventId,
      tokens[0]
    );
    expect(afterDuplicateDone.participant.revealCompletedAt).toBe(
      firstConfirmedAt
    );

    // Confirm remaining 9 participants reach 10/10 completion on Host Dashboard
    for (let i = 1; i < tokens.length; i++) {
      await store.markRevealDone(created.event.eventId, tokens[i]);
    }
    const finalDashboard = store.getHostDashboard(created.event.eventId, {
      hostToken: created.hostToken,
    });
    expect(
      finalDashboard.participants.filter((p) => p.revealCompleted)
    ).toHaveLength(10);

    // Owner analytics exposes aggregate counts only (never private event names)
    await store.recordVisit('visitor-1');
    await store.recordVisit('visitor-1');
    const overview = store.getOwnerAnalyticsOverview();
    expect(overview.totals.visitors).toBe(2);
    expect(overview.totals.uniqueVisitors).toBe(1);
    expect(JSON.stringify(overview)).not.toContain('Office Party');
    expect(JSON.stringify(overview)).not.toContain('host@example.com');
  });

  it('synchronizes participant budgetSummary and supports Host Dashboard Yes/No participation toggling', async () => {
    const created = await store.createEvent({
      hostName: 'Clara Vance',
      eventName: 'Simplified Flow Test',
      eventType: 'Family',
      description: '',
      exchangeDate: '2026-12-25',
      currency: 'USD',
      suggestedMinBudget: 25,
      suggestedMaxBudget: 50,
      hostParticipates: false,
      authMethod: 'guest',
      hostEmail: null,
    });

    expect(created.event.participantCount).toBe(0);

    const p1 = await store.joinEvent(created.event.eventId, 'Liam Carter');
    const p2 = await store.joinEvent(created.event.eventId, 'Maya Brooks');

    // Host toggles participation to Yes inside Host Dashboard
    const joinedAsHost = await store.setHostParticipation(
      created.event.eventId,
      { hostToken: created.hostToken },
      true
    );
    expect(joinedAsHost.dashboard.event.hostParticipates).toBe(true);
    expect(joinedAsHost.dashboard.participants).toHaveLength(3);
    expect(joinedAsHost.hostParticipantToken).toBeTruthy();

    // Host toggles to No, removing host from participants cleanly
    const removedHost = await store.setHostParticipation(
      created.event.eventId,
      { hostToken: created.hostToken },
      false
    );
    expect(removedHost.dashboard.event.hostParticipates).toBe(false);
    expect(removedHost.dashboard.participants).toHaveLength(2);
    expect(removedHost.hostParticipantToken).toBeNull();

    // Old host participant token is invalidated once host opts out
    expect(() =>
      store.getParticipantHub(
        created.event.eventId,
        joinedAsHost.hostParticipantToken!
      )
    ).toThrow(StoreError);

    // Re-join as host (Yes) and verify live budgetSummary across participant hubs
    const reJoinedAsHost = await store.setHostParticipation(
      created.event.eventId,
      { hostToken: created.hostToken },
      true
    );
    expect(reJoinedAsHost.dashboard.participants).toHaveLength(3);

    await store.submitBudgetVote(created.event.eventId, p1.participantToken, {
      choice: 'SUGGEST',
      suggestedMin: 30,
      suggestedMax: 60,
    });

    // Other participant tab sees updated budgetSummary automatically
    const p2Hub = store.getParticipantHub(
      created.event.eventId,
      p2.participantToken
    );
    expect(p2Hub.budgetSummary.totalParticipants).toBe(3);
    expect(p2Hub.budgetSummary.votedCount).toBe(1);
    expect(p2Hub.budgetSummary.suggestCount).toBe(1);
    expect(p2Hub.budgetSummary.pendingCount).toBe(2);
    expect(p2Hub.budgetSummary.suggestions).toEqual([
      { suggestedMin: 30, suggestedMax: 60 },
    ]);

    // Finalizing budget locks budgetFinalized so participants advance to Waiting for Draw
    await store.finalizeBudget(
      created.event.eventId,
      { hostToken: created.hostToken },
      { finalMinBudget: 30, finalMaxBudget: 55 }
    );
    const p2AfterBudget = store.getParticipantHub(
      created.event.eventId,
      p2.participantToken
    );
    expect(p2AfterBudget.event.budgetFinalized).toBe(true);
    expect(p2AfterBudget.event.finalMinBudget).toBe(30);
    expect(p2AfterBudget.event.finalMaxBudget).toBe(55);

    // Draw runs cleanly with 3 participants (Host + Liam + Maya)
    const drawn = await store.startDraw(created.event.eventId, {
      hostToken: created.hostToken,
    });
    expect(drawn.event.status).toBe('DRAWN');
    expect(drawn.assignments).toHaveLength(3);

    // Changing Yes/No after draw is blocked
    await expect(
      store.setHostParticipation(
        created.event.eventId,
        { hostToken: created.hostToken },
        false
      )
    ).rejects.toMatchObject({ status: 409, code: 'EVENT_LOCKED' });

    // Participating host can still refresh/open their private participant link after draw
    const postDrawHostAccess = await store.setHostParticipation(
      created.event.eventId,
      { hostToken: created.hostToken },
      true
    );
    expect(postDrawHostAccess.hostParticipantToken).toBeTruthy();
    const hostHub = store.getParticipantHub(
      created.event.eventId,
      postDrawHostAccess.hostParticipantToken!
    );
    expect(hostHub.assignment).not.toBeNull();
    expect(hostHub.assignment!.recipientName).not.toBe('Clara Vance');
  });

  it('formats INR default budget as ₹500 – ₹1,000 while preserving other currencies', () => {
    expect(formatBudgetRange(500, 1000, 'INR')).toBe('₹500 – ₹1,000');
    expect(formatBudgetRange(20, 40, 'USD')).toBe('$20 – $40');
    expect(formatBudgetRange(25, 50, 'EUR')).toBe('€25 – €50');
  });

  it('derives default event names when omitted and returns tailored reveal copy by eventType', async () => {
    expect(deriveDefaultEventName('Ramesh', 'Friends')).toBe(
      'Friends Secret Santa'
    );
    expect(deriveDefaultEventName('Ramesh', 'Other')).toBe(
      "Ramesh's Secret Santa"
    );

    const created = await store.createEvent({
      hostName: 'Ramesh',
      eventType: 'Office / Team',
      description: '',
      exchangeDate: '2026-12-25',
      currency: 'INR',
      suggestedMinBudget: 500,
      suggestedMaxBudget: 1000,
      hostParticipates: false,
      authMethod: 'guest',
      hostEmail: null,
    });
    expect(created.event.eventName).toBe('Office / Team Secret Santa');

    const familyCopy = getRevealCopy('Family');
    const officeCopy = getRevealCopy('Office / Team');
    expect(familyCopy.headerLabel).toBe('FAMILY SECRET SANTA');
    expect(officeCopy.headerLabel).toBe('TEAM SECRET SANTA');
    expect(familyCopy.revealHeadline).not.toBe(officeCopy.revealHeadline);
  });

  it('rejects HTML fallback or missing eventId cleanly instead of crashing on undefined.eventId', async () => {
    const sampleInput = {
      hostName: 'Ramesh',
      eventType: 'Friends' as const,
      description: '',
      exchangeDate: '2026-12-25',
      currency: 'INR',
      suggestedMinBudget: 500,
      suggestedMaxBudget: 1000,
      hostParticipates: false,
      authMode: 'guest' as const,
    };

    // Case 1: Static hosting returns HTTP 200 HTML (e.g., Firebase Hosting SPA fallback)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      )
    );
    await expect(createEvent(sampleInput)).rejects.toMatchObject({
      name: 'ApiError',
      code: 'API_UNREACHABLE',
    });

    // Case 2: JSON payload missing event/eventId
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, data: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    await expect(createEvent(sampleInput)).rejects.toBeInstanceOf(ApiError);

    // Case 3: Wrapped { ok: true, data: { event, hostToken } } envelope succeeds cleanly
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              event: {
                eventId: 'EVT-WRAP01',
                eventName: 'Friends Secret Santa',
                eventType: 'Friends',
                description: '',
                exchangeDate: '2026-12-25',
                currency: 'INR',
                suggestedMinBudget: 500,
                suggestedMaxBudget: 1000,
                finalMinBudget: null,
                finalMaxBudget: null,
                budgetFinalized: false,
                hostName: 'Ramesh',
                status: 'OPEN',
                participantCount: 0,
                createdAt: '2026-12-07T00:00:00.000Z',
              },
              hostToken: 'htok_wrap01',
              hostParticipantToken: null,
            },
          }),
          {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      )
    );
    const unwrapped = await createEvent(sampleInput);
    expect(unwrapped.event.eventId).toBe('EVT-WRAP01');
    expect(unwrapped.invitePath).toBe('/join/EVT-WRAP01');
    expect(unwrapped.hostManagePath).toBe('/host/EVT-WRAP01/htok_wrap01');
  });
});
