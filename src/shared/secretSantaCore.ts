export interface NormalizedNameResult {
  display: string;
  normalized: string;
}

/**
 * Normalizes a participant full name by trimming outer whitespace,
 * collapsing internal whitespace runs to a single space, and producing
 * a case-insensitive normalized key for duplicate detection.
 */
export function normalizeParticipantName(rawName: string): NormalizedNameResult {
  const display = rawName.trim().replace(/\s+/g, ' ');
  const normalized = display.toLowerCase();
  return { display, normalized };
}

export function validateParticipantName(rawName: string): {
  valid: boolean;
  error?: string;
  display: string;
  normalized: string;
} {
  const { display, normalized } = normalizeParticipantName(rawName);
  if (!display) {
    return { valid: false, error: 'Please enter your full name.', display, normalized };
  }
  if (display.length < 2) {
    return { valid: false, error: 'Name must be at least 2 characters long.', display, normalized };
  }
  if (display.length > 80) {
    return { valid: false, error: 'Name must be 80 characters or fewer.', display, normalized };
  }
  return { valid: true, display, normalized };
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface DerangementPair {
  giverId: string;
  recipientId: string;
}

/**
 * Generates a cryptographically / uniformly valid Secret Santa derangement
 * for N >= 3 participants:
 *  - Nobody receives themselves (giverId !== recipientId)
 *  - Every participant gives exactly once
 *  - Every participant receives exactly once
 *  - No duplicate assignments
 */
export function generateDerangement(
  participantIds: string[],
  randomFn: () => number = Math.random
): DerangementPair[] {
  const uniqueIds = Array.from(new Set(participantIds.map((id) => id.trim()).filter(Boolean)));
  const n = uniqueIds.length;

  if (uniqueIds.length !== participantIds.length) {
    throw new Error('Duplicate participant IDs detected before draw.');
  }
  if (n < 3) {
    throw new Error('At least 3 participants are required to run a Secret Santa draw.');
  }

  // Try unbiased Fisher-Yates rejection sampling (succeeds ~36.8% per attempt for any N >= 3).
  const maxAttempts = 64;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shuffled = [...uniqueIds];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    let hasSelfAssignment = false;
    for (let i = 0; i < n; i++) {
      if (uniqueIds[i] === shuffled[i]) {
        hasSelfAssignment = true;
        break;
      }
    }

    if (!hasSelfAssignment) {
      const pairs = uniqueIds.map((giverId, idx) => ({
        giverId,
        recipientId: shuffled[idx],
      }));
      assertValidDerangement(uniqueIds, pairs);
      return pairs;
    }
  }

  // Deterministic O(N) Sattolo's algorithm fallback (produces a single N-cycle, guaranteed derangement).
  const cycle = [...uniqueIds];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * i); // strictly < i
    const tmp = cycle[i];
    cycle[i] = cycle[j];
    cycle[j] = tmp;
  }

  const pairs = uniqueIds.map((giverId, idx) => ({
    giverId,
    recipientId: cycle[idx],
  }));
  assertValidDerangement(uniqueIds, pairs);
  return pairs;
}

export function assertValidDerangement(
  participantIds: string[],
  pairs: DerangementPair[]
): void {
  if (pairs.length !== participantIds.length) {
    throw new Error('Assignment count does not match participant count.');
  }

  const participantSet = new Set(participantIds);
  const givers = new Set<string>();
  const recipients = new Set<string>();

  for (const pair of pairs) {
    if (!participantSet.has(pair.giverId) || !participantSet.has(pair.recipientId)) {
      throw new Error('Assignment references unknown participant.');
    }
    if (pair.giverId === pair.recipientId) {
      throw new Error('Invalid draw: participant cannot be assigned to themselves.');
    }
    if (givers.has(pair.giverId)) {
      throw new Error('Invalid draw: duplicate giver detected.');
    }
    if (recipients.has(pair.recipientId)) {
      throw new Error('Invalid draw: duplicate recipient detected.');
    }
    givers.add(pair.giverId);
    recipients.add(pair.recipientId);
  }

  if (givers.size !== participantSet.size || recipients.size !== participantSet.size) {
    throw new Error('Invalid draw: incomplete participant coverage.');
  }
}

export function formatCurrencyAmount(amount: number, currency = 'USD'): string {
  const normalized = String(currency || 'USD').trim().toUpperCase() || 'USD';
  const locale = normalized === 'INR' ? 'en-IN' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: normalized,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${normalized} ${amount}`;
  }
}

export function formatBudgetRange(
  min: number | null,
  max: number | null,
  currency = 'USD'
): string {
  if (min === null || max === null) return 'Not set';
  if (min === max) return formatCurrencyAmount(min, currency);
  return `${formatCurrencyAmount(min, currency)} – ${formatCurrencyAmount(max, currency)}`;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function deriveDefaultEventName(
  hostName: string,
  eventType?: string
): string {
  const cleanHost = hostName.trim().replace(/\s+/g, ' ');
  const cleanType = (eventType || '').trim();
  if (!cleanType || cleanType === 'Other') {
    return cleanHost ? `${cleanHost}'s Secret Santa` : 'Secret Santa Exchange';
  }
  return `${cleanType} Secret Santa`;
}

export interface TailoredRevealCopy {
  headerLabel: string;
  sealedTagline: string;
  revealHeadline: string;
  revealSubnote: string;
  doneSubline: string;
  pngFooter: string;
}

export function getRevealCopy(eventType?: string): TailoredRevealCopy {
  switch (eventType) {
    case 'Family':
      return {
        headerLabel: 'FAMILY SECRET SANTA',
        sealedTagline: 'A heartfelt family surprise awaits',
        revealHeadline: 'A thoughtful family surprise starts with you.',
        revealSubnote: 'Bring warmth and joy to your family celebration!',
        doneSubline: 'Confirmed! Have a warm, joyful family gift exchange.',
        pngFooter: 'Keep this family match secret until gift time.',
      };
    case 'Friends':
      return {
        headerLabel: 'FRIENDS SECRET SANTA',
        sealedTagline: 'Time to surprise a great friend',
        revealHeadline: 'Time to surprise someone special in the crew!',
        revealSubnote: 'Pick something fun, thoughtful, and memorable.',
        doneSubline: 'Confirmed! Ready for a fun exchange with friends.',
        pngFooter: 'Keep this secret from the group until gift day.',
      };
    case 'Office / Team':
      return {
        headerLabel: 'TEAM SECRET SANTA',
        sealedTagline: 'Your workplace gift match is sealed',
        revealHeadline: 'Your team Secret Santa match is ready.',
        revealSubnote: 'Keep it quiet around the desk until exchange day!',
        doneSubline: 'Confirmed! Happy gifting with your team.',
        pngFooter: 'Keep your teammate match confidential until exchange day.',
      };
    case 'Community / Club':
      return {
        headerLabel: 'COMMUNITY SECRET SANTA',
        sealedTagline: 'Spread cheer across your group',
        revealHeadline: 'Make a fellow member’s day with a thoughtful gift.',
        revealSubnote: 'Every small surprise brings the group closer!',
        doneSubline: 'Confirmed! Enjoy your community gift exchange.',
        pngFooter: 'Keep this match private until your group exchange.',
      };
    default:
      return {
        headerLabel: 'SECRET SANTA',
        sealedTagline: 'The magic of giving starts here',
        revealHeadline: 'You’ve got someone special to surprise!',
        revealSubnote: 'Make their celebration unforgettable!',
        doneSubline: 'Confirmed! Have a wonderful day and happy gifting.',
        pngFooter: 'Keep this recipient secret until the gift exchange.',
      };
  }
}

