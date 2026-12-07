import type { SubmissionItem } from './submission.js';

export type CelebrationScrollMode = 'continuous' | 'step';
export type CelebrationSortMode = 'auto_first' | 'pinned_first';
export type SuccessStorySource = 'auto' | 'manual';
export type SuccessStoryPairType = 'couple' | 'solo' | 'offline_text';

export interface SuccessStoryItem {
  id: number;
  matchRequestId: number | null;
  source: SuccessStorySource;
  message: string;
  guestALabel: string;
  guestBLabel: string;
  guestASubmissionId?: number | null;
  guestBSubmissionId?: number | null;
  guestACode?: string;
  guestBCode?: string;
  pairType?: SuccessStoryPairType;
  matchmakerName: string;
  celebratedDate: string;
  isVisible: boolean;
  isPinned: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MarkPairedPayload {
  partnerMode: 'internal' | 'external';
  partnerGuestCode?: string;
  partnerLabel?: string;
  celebratedDate?: string;
  publishToBanner?: boolean;
  message?: string;
}

export interface MarkPairedResponse {
  ok: true;
  story: SuccessStoryItem;
  submission: SubmissionItem;
  partnerSubmission?: SubmissionItem | null;
}

export interface UnpairResponse {
  ok: true;
  restoredSubmissionIds: number[];
  deletedStoryId: number | null;
  submission: SubmissionItem;
}

export interface CelebrationConfig {
  enabled: boolean;
  limit: number;
  mode: CelebrationScrollMode;
  sortMode: CelebrationSortMode;
}

export interface PublicCelebrationsResponse {
  config: CelebrationConfig;
  items: SuccessStoryItem[];
  totalVisible: number;
}
