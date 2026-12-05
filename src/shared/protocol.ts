// Shared wire protocol between Devvit client entrypoints and Express/Devvit server.

import type { Faction } from './types.ts';
import type { RoundId, RoundPlayResult, RoundSpec } from './daily.ts';

export type { Faction };

export interface GhostBossInfo {
  username: string;
  faction: Faction;
  score: number;
  parScore: number;
  handLabel: string;
  snoovatarUrl: string | null;
  dateUtc: string;
  isDefaultBoss: boolean;
}

export interface TombstoneEntry {
  username: string;
  faction: Faction;
  epitaphId: string;
  epitaphText: string;
  roundLost: RoundId;
  createdAt: number;
}

export interface LeaderboardRow {
  rank: number;
  username: string;
  faction: Faction;
  score: number;
  wins: number;
  goldenCuts: number;
  snoovatarUrl: string | null;
}

export interface FirstCutHonor {
  username: string;
  snoovatarUrl: string | null;
  score: number;
}

export interface CompletedShootoutRecord {
  dateUtc: string;
  faction: Faction;
  masks: [number, number, number];
  score: number;
  parScore: number;
  wins: number;
  goldenCuts: number;
  rank: number;
  percentile: number;
  submittedAt: number;
}

export interface CommunitySummary {
  totalPlayers: number;
  beatBossCount: number;
  cowboyPlayers: number;
  wizardPlayers: number;
  cowboyPoints: number;
  wizardPoints: number;
  top3: LeaderboardRow[];
  boss: GhostBossInfo;
  firstGoldenOutlaw: FirstCutHonor | null;
  latestTombstones: TombstoneEntry[];
}

export interface UserSessionState {
  loggedIn: boolean;
  username: string | null;
  snoovatarUrl: string | null;
  faction: Faction | null;
  streak: number;
  bestStreak: number;
  alreadyCompleted: boolean;
  savedRun: CompletedShootoutRecord | null;
  commentPosted: boolean;
  tombstonePlaced: boolean;
}

export interface DailyStateResponse {
  dateUtc: string;
  editionNumber: number;
  difficultyLabel: string;
  totalParScore: number;
  subredditName: string;
  isPracticePost: boolean;
  rounds: [RoundSpec, RoundSpec, RoundSpec];
  community: CommunitySummary;
  user: UserSessionState;
}

export interface SubmitShootoutRequest {
  dateUtc: string;
  faction: Faction;
  masks: [number, number, number];
}

export interface SubmitShootoutResponse {
  ok: true;
  ranked: boolean;
  record: CompletedShootoutRecord;
  rounds: [RoundPlayResult, RoundPlayResult, RoundPlayResult];
  claimedFirstGolden: boolean;
  flairApplied: boolean;
  community: CommunitySummary;
  user: UserSessionState;
}

export interface PostReceiptResponse {
  ok: boolean;
  commentId?: string;
  message?: string;
}

export interface PlaceTombstoneRequest {
  dateUtc: string;
  epitaphId: string;
  roundLost: RoundId;
}

export const EPITAPH_PRESETS: ReadonlyArray<{ id: string; text: string }> = Object.freeze([
  { id: 'ace_left', text: 'Left an Ace on the rail for the Wizard.' },
  { id: 'stood_pat', text: 'Stood pat at High Noon with Two Pair.' },
  { id: 'inside_draw', text: 'Chased an inside straight past Midnight.' },
  { id: 'greedy_cut', text: 'Tossed four cards and drew pure dust.' },
]);
