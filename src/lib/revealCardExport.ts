import {
  formatBudgetRange,
  getRevealCopy,
} from '../shared/secretSantaCore';
import { EventType } from '../shared/types';

export interface RevealCardData {
  eventName: string;
  eventType?: EventType;
  participantName: string;
  recipientName: string;
  exchangeDate: string;
  minBudget: number | null;
  maxBudget: number | null;
  currency: string;
}

export interface HostSummaryCardData {
  eventName: string;
  eventType: EventType;
  hostName: string;
  exchangeDate: string;
  minBudget: number | null;
  maxBudget: number | null;
  currency: string;
  totalParticipants: number;
  revealedCount: number;
  pairings: Array<{
    giverName: string;
    recipientName: string;
    revealCompleted: boolean;
  }>;
}

/**
 * Renders a festive, high-resolution, screenshot-friendly PNG gift reveal card
 * directly via HTML5 Canvas so users can save it offline with zero external dependencies.
 */
export function downloadRevealCardPng(data: RevealCardData): void {
  const copy = getRevealCopy(data.eventType);
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background: deep evergreen slate
  ctx.fillStyle = '#10281E';
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative border frame
  ctx.strokeStyle = '#C59B27';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  ctx.strokeStyle = 'rgba(197, 155, 39, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(64, 64, width - 128, height - 128);

  // Inner ivory stationery card
  ctx.fillStyle = '#FAFAF8';
  ctx.fillRect(96, 120, width - 192, height - 240);

  // Top crimson ribbon stripe
  ctx.fillStyle = '#A31621';
  ctx.fillRect(96, 120, width - 192, 14);

  // Header brand tailored by event type
  ctx.fillStyle = '#A31621';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(copy.headerLabel, width / 2, 210);

  // Event Name
  ctx.fillStyle = '#18181B';
  ctx.font = '700 46px "Playfair Display", Georgia, serif';
  wrapCenteredText(ctx, data.eventName, width / 2, 290, width - 300, 56);

  // Divider line
  ctx.strokeStyle = '#E4E4E7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(220, 410);
  ctx.lineTo(width - 220, 410);
  ctx.stroke();

  // Giver line
  ctx.fillStyle = '#52525B';
  ctx.font = '500 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Prepared privately for ${data.participantName}`, width / 2, 485);

  // Prompt label
  ctx.fillStyle = '#A31621';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('YOUR GIFT RECIPIENT IS', width / 2, 585);

  // Recipient Name box
  ctx.fillStyle = '#F4F4F0';
  ctx.fillRect(156, 625, width - 312, 185);
  ctx.strokeStyle = '#D4D4CE';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(156, 625, width - 312, 185);

  ctx.fillStyle = '#10281E';
  ctx.font = '700 62px "Playfair Display", Georgia, serif';
  wrapCenteredText(ctx, data.recipientName, width / 2, 725, width - 360, 72);

  // Event details grid
  const budgetText = formatBudgetRange(data.minBudget, data.maxBudget, data.currency);
  const formattedDate = data.exchangeDate
    ? new Date(`${data.exchangeDate}T00:00:00`).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'To be confirmed';

  ctx.fillStyle = '#71717A';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('EXCHANGE DATE', width / 2, 905);
  ctx.fillStyle = '#18181B';
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formattedDate, width / 2, 950);

  ctx.fillStyle = '#71717A';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GIFT BUDGET', width / 2, 1030);
  ctx.fillStyle = '#18181B';
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(budgetText, width / 2, 1075);

  // Tailored Footer note
  ctx.fillStyle = '#71717A';
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(copy.pngFooter, width / 2, 1175);

  const link = document.createElement('a');
  const safeName = data.eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
  link.download = `secret-santa-${safeName || 'reveal'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/**
 * Renders the complete Secret Santa host exchange summary card (all participants
 * & pairings + event metadata) as a high-resolution PNG for the host to save.
 */
export function downloadHostSummaryCardPng(data: HostSummaryCardData): void {
  const rowHeight = 64;
  const headerBlockHeight = 590;
  const footerBlockHeight = 160;
  const width = 1080;
  const height = Math.max(
    1180,
    headerBlockHeight + data.pairings.length * rowHeight + footerBlockHeight
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background: deep evergreen
  ctx.fillStyle = '#10281E';
  ctx.fillRect(0, 0, width, height);

  // Gold borders
  ctx.strokeStyle = '#C59B27';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  ctx.strokeStyle = 'rgba(197, 155, 39, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(58, 58, width - 116, height - 116);

  // Inner ivory stationery card
  const cardX = 86;
  const cardY = 96;
  const cardW = width - 172;
  const cardH = height - 192;
  ctx.fillStyle = '#FAFAF8';
  ctx.fillRect(cardX, cardY, cardW, cardH);

  // Top crimson ribbon stripe
  ctx.fillStyle = '#A31621';
  ctx.fillRect(cardX, cardY, cardW, 14);

  // Header badge
  ctx.textAlign = 'center';
  ctx.fillStyle = '#A31621';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('HOST EXCHANGE SUMMARY  ·  SECRET SANTA', width / 2, 175);

  // Event Title
  ctx.fillStyle = '#10281E';
  ctx.font = '700 44px "Playfair Display", Georgia, serif';
  wrapCenteredText(ctx, data.eventName, width / 2, 245, cardW - 100, 52);

  // Host & Event Type subtitle
  ctx.fillStyle = '#52525B';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Hosted by ${data.hostName}  ·  ${data.eventType}`, width / 2, 315);

  // Metadata cards row (Exchange Date, Gift Budget, Completion)
  const budgetText = formatBudgetRange(data.minBudget, data.maxBudget, data.currency);
  const formattedDate = data.exchangeDate
    ? new Date(`${data.exchangeDate}T00:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'TBD';
  const completionText = `${data.revealedCount}/${data.totalParticipants} Confirmed`;

  const metaY = 355;
  const metaH = 104;
  const metaGap = 18;
  const metaBoxW = (cardW - 96 - metaGap * 2) / 3;
  const metaStartX = cardX + 48;
  const metas = [
    { label: 'EXCHANGE DATE', value: formattedDate },
    { label: 'GIFT BUDGET', value: budgetText },
    { label: 'REVEALS', value: completionText },
  ];

  metas.forEach((item, i) => {
    const bx = metaStartX + i * (metaBoxW + metaGap);
    ctx.fillStyle = '#F4F4F0';
    ctx.fillRect(bx, metaY, metaBoxW, metaH);
    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, metaY, metaBoxW, metaH);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#71717A';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(item.label, bx + metaBoxW / 2, metaY + 38);

    ctx.fillStyle = '#18181B';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateText(ctx, item.value, metaBoxW - 24), bx + metaBoxW / 2, metaY + 75);
  });

  // Table header
  const tableX = cardX + 48;
  const tableW = cardW - 96;
  const tableTop = 496;

  ctx.fillStyle = '#10281E';
  ctx.fillRect(tableX, tableTop, tableW, 52);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#E9C46A';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('SECRET SANTA', tableX + 26, tableTop + 32);
  ctx.fillText('ASSIGNED RECIPIENT', tableX + tableW * 0.48, tableTop + 32);
  ctx.textAlign = 'right';
  ctx.fillText('STATUS', tableX + tableW - 26, tableTop + 32);

  // Table rows
  data.pairings.forEach((pair, idx) => {
    const ry = tableTop + 52 + idx * rowHeight;
    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F4F4F0';
    ctx.fillRect(tableX, ry, tableW, rowHeight);

    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tableX, ry + rowHeight);
    ctx.lineTo(tableX + tableW, ry + rowHeight);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#18181B';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      truncateText(ctx, pair.giverName, tableW * 0.4),
      tableX + 26,
      ry + 39
    );

    ctx.fillStyle = '#1B4332';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      truncateText(ctx, `→  ${pair.recipientName}`, tableW * 0.38),
      tableX + tableW * 0.46,
      ry + 39
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = pair.revealCompleted ? '#166534' : '#B45309';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      pair.revealCompleted ? 'Confirmed' : 'Pending',
      tableX + tableW - 26,
      ry + 39
    );
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717A';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'Host-only record · Secret Santa – Spread the Surprise',
    width / 2,
    height - 135
  );

  const link = document.createElement('a');
  const safeName = data.eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
  link.download = `secret-santa-host-summary-${safeName || 'exchange'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function wrapCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const totalHeight = lines.length * lineHeight;
  let y = startY - (totalHeight - lineHeight) / 2;
  for (const line of lines.slice(0, 3)) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
}
