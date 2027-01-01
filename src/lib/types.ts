export type UserRole = 'player' | 'admin';

export type FreeFireMap = 'Bermuda' | 'Purgatory' | 'Kalahari' | 'Alpine' | 'NeXTerra';

export type TournamentStatus =
  | 'Upcoming'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Live'
  | 'Completed'
  | 'Cancelled';

export type MatchStatus =
  | 'Upcoming'
  | 'Room Details Published'
  | 'Live'
  | 'Completed'
  | 'Results Published';

export type PaymentStatus =
  | 'Pending'
  | 'Pending Verification'
  | 'Successful'
  | 'Approved'
  | 'Failed'
  | 'Rejected'
  | 'Resubmission Required'
  | 'Refunded';

export type PaymentSubmissionStatus =
  | 'Pending Verification'
  | 'Approved'
  | 'Rejected'
  | 'Resubmission Required';

export type ApprovalStatus = 'Pending' | 'Confirmed' | 'Approved' | 'Rejected';
export type PrizeStatus = 'Pending' | 'Processing' | 'Paid' | 'Failed';

export interface ScoringRules {
  placementPoints: Record<string, number>;
  killPointsPerKill: number;
  booyahBonus: number;
  tieBreakers?: string[];
}

export interface Profile {
  uid: string;
  username: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  freeFireUid?: string;
  avatarUrl?: string;
  teamId?: string;
  totalKills?: number;
  totalBooyahs?: number;
  totalMatches?: number;
  totalPoints?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface RosterMember {
  slot: string;
  name: string;
  freeFireUid: string;
  isSubstitute?: boolean;
}

export interface Team {
  id: string;
  teamCode: string;
  name: string;
  tag?: string;
  logoUrl?: string;
  captainUid: string;
  captainName: string;
  captainEmail?: string;
  captainPhone?: string;
  roster: RosterMember[];
  memberUids?: string[];
  matchesPlayed?: number;
  booyahs?: number;
  totalKills?: number;
  totalPoints?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface TeamInvitation {
  id: string;
  teamId: string;
  teamName: string;
  captainUid: string;
  inviteeEmail: string;
  inviteeUid?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface PrizeTier {
  rank: number;
  label: string;
  amount: number;
}

export interface TournamentQrCode {
  tournamentId: string;
  enabled: boolean;
  title: string;
  upiId?: string;
  description?: string;
  instructions?: string;
  imageDataUrl: string;
  fileName?: string;
  mimeType?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface Tournament {
  id: string;
  name: string;
  bannerUrl?: string;
  description?: string;
  gameMode?: 'Squad' | 'Duo' | 'Solo' | 'Clash Squad';
  maps?: FreeFireMap[];
  status: TournamentStatus;
  registrationOpenDate?: string;
  registrationCloseDate?: string;
  tournamentDate: string;
  matchTime?: string;
  entryFee: number;
  prizePool: number;
  prizeBreakdown?: PrizeTier[];
  maxTeams: number;
  minTeams?: number;
  registeredCount?: number;
  numberOfMatches?: number;
  rules?: string;
  scoringRules: ScoringRules;
  qrEnabled?: boolean;
  qrTitle?: string;
  qrUpiId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TournamentRegistration {
  id: string;
  registrationCode: string;
  tournamentId: string;
  tournamentName: string;
  teamId: string;
  teamName: string;
  captainUid: string;
  entryFee: number;
  paymentMethod?: 'qr' | 'free';
  paymentStatus: PaymentStatus;
  paymentId?: string;
  submissionId?: string;
  approvalStatus: ApprovalStatus;
  createdAt: string;
}

export interface PaymentSubmission {
  id: string;
  submissionCode: string;
  userId: string;
  playerName: string;
  playerEmail?: string;
  teamId: string;
  teamName: string;
  tournamentId: string;
  tournamentName: string;
  registrationId?: string;
  paymentId?: string;
  utrNumber: string;
  amount: number;
  paymentDate: string;
  paymentTime: string;
  screenshotFileName?: string;
  status: PaymentSubmissionStatus;
  rejectionReason?: string;
  resubmissionNote?: string;
  verifiedBy?: string;
  verifiedByEmail?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentScreenshot {
  submissionId: string;
  userId: string;
  imageDataUrl: string;
  mimeType: string;
  fileName: string;
  uploadedAt: string;
}

export interface Match {
  id: string;
  tournamentId: string;
  tournamentName: string;
  matchNumber: number;
  map: FreeFireMap;
  matchDate: string;
  matchTime?: string;
  status: MatchStatus;
  roomPublished: boolean;
  participatingTeamIds?: string[];
  createdAt: string;
}

export interface MatchRoomDetails {
  matchId: string;
  tournamentId: string;
  roomId: string;
  roomPassword: string;
  note?: string;
  published: boolean;
  participantUids?: string[];
  updatedAt: string;
}

export interface MatchResult {
  id: string;
  tournamentId: string;
  tournamentName?: string;
  matchId: string;
  matchNumber: number;
  map?: string;
  teamId: string;
  teamName: string;
  teamLogoUrl?: string;
  placement: number;
  kills: number;
  booyah: boolean;
  placementPoints: number;
  killPoints: number;
  booyahPoints: number;
  totalPoints: number;
  status: 'draft' | 'published';
  enteredBy: string;
  updatedAt: string;
}

export interface MatchResultScreenshot {
  matchId: string;
  tournamentId: string;
  imageDataUrl: string;
  mimeType: string;
  fileName: string;
  published: boolean;
  uploadedBy: string;
  updatedAt: string;
}

export interface PlayerMatchStat {
  id: string;
  tournamentId: string;
  tournamentName?: string;
  matchId: string;
  matchNumber: number;
  teamId: string;
  teamName: string;
  playerName: string;
  freeFireUid?: string;
  publicUid?: boolean;
  kills: number;
  status: 'draft' | 'published';
  enteredBy: string;
  updatedAt: string;
}

export interface LeaderboardRow {
  rank: number;
  teamId: string;
  teamName: string;
  teamLogoUrl?: string;
  matchesPlayed: number;
  booyahs: number;
  totalKills: number;
  placementPoints: number;
  killPoints: number;
  booyahPoints: number;
  totalPoints: number;
  bestPlacement: number;
}

export interface Payment {
  id: string;
  transactionId: string;
  registrationId?: string;
  submissionId?: string;
  tournamentId: string;
  tournamentName: string;
  teamId: string;
  teamName: string;
  payerUid: string;
  payerName?: string;
  amount: number;
  currency?: string;
  method?: string;
  channel?: 'qr' | 'free';
  utrNumber?: string;
  status: PaymentStatus;
  verified?: boolean;
  refundId?: string;
  createdAt: string;
}

export interface Prize {
  id: string;
  tournamentId: string;
  tournamentName: string;
  tournamentDate?: string;
  rank: number;
  teamId: string;
  teamName: string;
  teamLogoUrl?: string;
  amount: number;
  status: PrizeStatus;
  payoutReference?: string;
  published: boolean;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  category: 'Tournament' | 'Schedule' | 'Results' | 'Winners' | 'Prize' | 'General';
  tournamentId?: string;
  createdBy: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  title: string;
  message: string;
  category?: string;
  read: boolean;
  createdAt: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'Open' | 'Resolved';
  createdAt: string;
}

export interface WebsiteSettings {
  siteName: string;
  tagline: string;
  supportEmail?: string;
  whatsappLink?: string;
  discordLink?: string;
  instagramLink?: string;
  youtubeLink?: string;
  defaultScoring: ScoringRules;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  createdAt: string;
}
