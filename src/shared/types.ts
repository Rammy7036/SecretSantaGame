export type HostAuthMethod = 'google' | 'email_otp' | 'guest';

export type EventStatus = 'OPEN' | 'DRAWN';

export type EventType =
  | 'Family'
  | 'Friends'
  | 'Office / Team'
  | 'Community / Club'
  | 'Other';

export type BudgetVoteChoice = 'ACCEPT' | 'SUGGEST' | 'SKIP';

export interface GameRecord {
  eventId: string;
  eventName: string;
  eventType: EventType;
  description: string;
  exchangeDate: string;
  currency: string;
  suggestedMinBudget: number;
  suggestedMaxBudget: number;
  finalMinBudget: number | null;
  finalMaxBudget: number | null;
  budgetFinalized: boolean;
  hostName: string;
  hostEmail: string | null;
  hostAuthMethod: HostAuthMethod;
  hostParticipates: boolean;
  hostTokenHash: string;
  status: EventStatus;
  drawnAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantRecord {
  participantId: string;
  eventId: string;
  fullName: string;
  normalizedName: string;
  isHost: boolean;
  participantTokenHash: string;
  revealCompleted: boolean;
  revealCompletedAt: string | null;
  joinedAt: string;
}

export interface BudgetVoteRecord {
  voteId: string;
  eventId: string;
  participantId: string;
  choice: BudgetVoteChoice;
  suggestedMin: number | null;
  suggestedMax: number | null;
  votedAt: string;
}

export interface AssignmentRecord {
  assignmentId: string;
  eventId: string;
  giverId: string;
  recipientId: string;
  createdAt: string;
}

export interface ActivityLogRecord {
  logId: string;
  eventId: string;
  actorType: 'HOST' | 'PARTICIPANT' | 'SYSTEM';
  action: string;
  detail: string;
  createdAt: string;
}

export interface AnalyticsDailyRecord {
  periodKey: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  visitors: number;
  uniqueVisitorHashes: string[];
  eventsCreated: number;
  participantsJoined: number;
  drawsCompleted: number;
}

export interface ConfigurationRecord {
  key: string;
  value: string;
  updatedAt: string;
}

export interface CentralSpreadsheetSchema {
  Games: GameRecord[];
  Participants: ParticipantRecord[];
  BudgetVotes: BudgetVoteRecord[];
  Assignments: AssignmentRecord[];
  ActivityLogs: ActivityLogRecord[];
  Analytics: AnalyticsDailyRecord[];
  Configuration: ConfigurationRecord[];
}

export interface HostSessionUser {
  email: string;
  name: string;
  authMethod: 'google' | 'email_otp';
  token: string;
}

export interface PublicEventSummary {
  eventId: string;
  eventName: string;
  eventType: EventType;
  description: string;
  exchangeDate: string;
  currency: string;
  suggestedMinBudget: number;
  suggestedMaxBudget: number;
  finalMinBudget: number | null;
  finalMaxBudget: number | null;
  budgetFinalized: boolean;
  hostName: string;
  status: EventStatus;
  participantCount: number;
  createdAt: string;
}

export interface ParticipantHubData {
  event: PublicEventSummary;
  participant: {
    participantId: string;
    fullName: string;
    isHost: boolean;
    revealCompleted: boolean;
    revealCompletedAt: string | null;
    joinedAt: string;
  };
  myVote: {
    choice: BudgetVoteChoice;
    suggestedMin: number | null;
    suggestedMax: number | null;
    votedAt: string;
  } | null;
  budgetSummary: {
    totalParticipants: number;
    votedCount: number;
    acceptCount: number;
    suggestCount: number;
    skipCount: number;
    pendingCount: number;
    suggestions: Array<{
      suggestedMin: number;
      suggestedMax: number;
    }>;
  };
  assignment: {
    recipientName: string;
    drawnAt: string;
  } | null;
}

export interface HostParticipationResult {
  dashboard: HostDashboardData;
  hostParticipantPath: string | null;
}

export interface HostDashboardData {
  event: PublicEventSummary & {
    hostEmail: string | null;
    hostAuthMethod: HostAuthMethod;
    hostParticipates: boolean;
    drawnAt: string | null;
  };
  participants: Array<{
    participantId: string;
    fullName: string;
    isHost: boolean;
    revealCompleted: boolean;
    revealCompletedAt: string | null;
    joinedAt: string;
    vote: {
      choice: BudgetVoteChoice;
      suggestedMin: number | null;
      suggestedMax: number | null;
      votedAt: string;
    } | null;
  }>;
  budgetSummary: {
    totalParticipants: number;
    votedCount: number;
    acceptCount: number;
    suggestCount: number;
    skipCount: number;
    pendingCount: number;
    suggestions: Array<{
      participantName: string;
      suggestedMin: number;
      suggestedMax: number;
    }>;
  };
  assignments: Array<{
    giverId: string;
    giverName: string;
    recipientId: string;
    recipientName: string;
    revealCompleted: boolean;
    revealCompletedAt: string | null;
  }>;
  recentLogs: Array<{
    logId: string;
    actorType: string;
    action: string;
    detail: string;
    createdAt: string;
  }>;
}

export interface OwnerAnalyticsOverview {
  totals: {
    visitors: number;
    uniqueVisitors: number;
    eventsCreated: number;
    activeEvents: number;
    completedDraws: number;
    participantsJoined: number;
  };
  daily: Array<{
    date: string;
    visitors: number;
    uniqueVisitors: number;
    eventsCreated: number;
    participantsJoined: number;
    drawsCompleted: number;
  }>;
  monthly: Array<{
    month: string;
    visitors: number;
    uniqueVisitors: number;
    eventsCreated: number;
    participantsJoined: number;
    drawsCompleted: number;
  }>;
}
