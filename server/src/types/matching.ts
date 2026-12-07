export type MatchRequestStatus =
  | 'pending'
  | 'contacted'
  | 'evaluating'
  | 'agreed'
  | 'meetup'
  | 'completed'
  | 'closed';

export interface MatchRequestLogItem {
  id: number;
  matchRequestId: number;
  status: MatchRequestStatus;
  note: string;
  operatorUserId: number | null;
  operatorName: string;
  createdAt: string;
}

export interface ClientMatchRequestItem {
  id: number;
  direction?: 'outgoing' | 'incoming';
  isAnonymousOrigin?: boolean;
  identityUnlocked?: boolean;
  isAnonymousLocked?: boolean;
  sourceBoardPostId?: number | null;
  sourceAnonymousAlias?: string;
  toGuestCode: string;
  toDisplayTitle: string;
  toGender: 'male' | 'female';
  toAge: number | null;
  toCity: string;
  toCoverPhotoId: string | null;
  isMutual: boolean;
  note: string;
  status: MatchRequestStatus;
  matchmakerReply: string;
  handlerMatchmakerName: string;
  handlerMatchmakerWechat: string;
  progressLogs: MatchRequestLogItem[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffMatchRequestItem {
  id: number;
  fromSubmissionId: number;
  fromGuestCode: string;
  fromFullName: string;
  fromGender: 'male' | 'female';
  fromAge: number | null;
  fromPhoneMasked: string;
  toSubmissionId: number;
  toGuestCode: string;
  toFullName: string;
  toGender: 'male' | 'female';
  toAge: number | null;
  toOwnerMatchmakerName: string;
  handlerMatchmakerId: number;
  handlerMatchmakerName: string;
  isMutual: boolean;
  note: string;
  status: MatchRequestStatus;
  matchmakerReply: string;
  progressLogs: MatchRequestLogItem[];
  isAnonymousOrigin?: boolean;
  identityUnlocked?: boolean;
  sourceBoardPostId?: number | null;
  sourceAnonymousAlias?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecommendationCandidate {
  id: number;
  guestCode: string;
  fullName: string;
  displayTitle: string;
  gender: 'male' | 'female';
  age: number | null;
  birthYear: number | null;
  heightCm: number | null;
  education: string;
  occupation: string;
  annualIncome: string;
  city: string;
  housingStatus: string;
  carStatus: string;
  maritalStatus: string;
  guestPublicVisible: boolean;
  isFeatured: boolean;
  ownerMatchmakerId: number;
  ownerMatchmakerName: string;
  coverPhotoId: string | null;
  matchScore: number;
  matchReasons: string[];
  hasPriorMatchDirection: boolean;
  priorDirectionLabel: string;
}
