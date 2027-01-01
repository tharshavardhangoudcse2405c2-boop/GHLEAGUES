export type UserRole = 'player' | 'organizer' | 'super_admin' | 'admin';

export type OrganizerStatus = 'active' | 'suspended' | 'revoked';

export type OrganizerApplicationStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';

export type FreeFireMap = 'Bermuda' | 'Purgatory' | 'Kalahari' | 'Alpine' | 'NeXTerra';

export type TournamentStatus =
  | 'Upcoming'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Live'
  | 'Completed'
  | 'Cancelled'
  | 'Archived'
  | 'Pending Approval'
  | 'Rejected';

export type ProposalApprovalStatus =
  | 'Pending Admin Approval'
  | 'Approved'
  | 'Rejected';

export type PublicationStatus = 'Draft' | 'Published' | 'Unpublished' | 'Archived';

export type MatchStatus =
  | 'Upcoming'
  | 'Room Details Published'
  | 'Live'
  | 'Completed'
  | 'Results Published'
  | 'Cancelled';

export type PaymentStatus =
  | 'Pending'
  | 'Pending OCR'
  | 'Pending Verification'
  | 'UTR Matched'
  | 'UTR Mismatched'
  | 'Manual Review'
  | 'Amount Mismatch'
  | 'Pending Admin Approval'
  | 'Successful'
  | 'Approved'
  | 'Failed'
  | 'Rejected'
  | 'Resubmission Required'
  | 'Refunded';

export type PaymentSubmissionStatus =
  | 'Pending OCR'
  | 'Pending Verification'
  | 'UTR Matched'
  | 'UTR Mismatched'
  | 'Manual Review'
  | 'Amount Mismatch'
  | 'Pending Admin Approval'
  | 'Approved'
  | 'Rejected'
  | 'Resubmission Required';

export type UtrMatchStatus = 'MATCH' | 'MISMATCH' | 'UNREADABLE' | 'PENDING';

export type ApprovalStatus =
  | 'Draft'
  | 'Submitted'
  | 'Payment Pending Verification'
  | 'Payment Rejected'
  | 'Payment Approved'
  | 'Registration Confirmed'
  | 'Cancelled'
  | 'Pending'
  | 'Confirmed'
  | 'Approved'
  | 'Rejected';

export type PrizeStatus = 'Pending' | 'Processing' | 'Paid' | 'Failed' | 'Cancelled';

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
  suspended?: boolean;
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
  status?: 'Active' | 'Pending' | 'Approved' | 'Rejected' | 'Removed';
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
  organizerId?: string;
  organizerName?: string;
  organizerType?: 'admin' | 'player';
  approvalStatus?: ProposalApprovalStatus;
  publicationStatus?: PublicationStatus;
  contactInfo?: string;
  rejectionReason?: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface OrganizerRecord {
  uid: string;
  email: string;
  fullName: string;
  status: OrganizerStatus;
  approvedBy: string;
  approvedByEmail?: string;
  approvedAt: string;
  reason?: string;
  updatedAt: string;
}

export interface OrganizerApplication {
  id: string;
  applicantUid: string;
  fullName: string;
  email: string;
  phone: string;
  gamingExperience: string;
  organizingExperience: string;
  reason: string;
  status: OrganizerApplicationStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizerLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorName?: string;
  action: string;
  targetType: string;
  targetId?: string;
  tournamentId?: string;
  summary: string;
  createdAt: string;
}

export interface TournamentProposal {
  id: string;
  name: string;
  bannerUrl?: string;
  description?: string;
  gameMode: 'Squad' | 'Duo' | 'Solo' | 'Clash Squad';
  maps: FreeFireMap[];
  tournamentDate: string;
  matchTime?: string;
  matchSchedule?: string;
  registrationOpenDate?: string;
  registrationCloseDate?: string;
  entryFee: number;
  prizePool: number;
  maxTeams: number;
  minTeams: number;
  numberOfMatches: number;
  rules?: string;
  qrTitle?: string;
  qrUpiId?: string;
  qrInstructions?: string;
  qrImageDataUrl?: string;
  qrFileName?: string;
  contactInfo?: string;
  organizerId: string;
  organizerName: string;
  organizerEmail?: string;
  approvalStatus: ProposalApprovalStatus;
  rejectionReason?: string;
  publishedTournamentId?: string;
  reviewedBy?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentRegistration {
  id: string;
  registrationCode: string;
  tournamentId: string;
  tournamentName: string;
  teamId: string;
  teamName: string;
  captainUid: string;
  captainName?: string;
  captainEmail?: string;
  captainPhone?: string;
  entryFee: number;
  paymentMethod?: 'qr' | 'free';
  paymentStatus: PaymentStatus;
  paymentId?: string;
  submissionId?: string;
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  createdAt: string;
  updatedAt?: string;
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
  extractedUtr?: string;
  expectedAmount?: number;
  extractedAmount?: number | null;
  amount: number;
  amountMatch?: boolean;
  paymentDate: string;
  paymentTime: string;
  screenshotFileName?: string;
  ocrStatus?: 'pending' | 'completed' | 'unreadable' | 'error';
  ocrConfidence?: 'high' | 'medium' | 'low' | 'none';
  ocrConfidenceScore?: number;
  utrMatchStatus?: UtrMatchStatus;
  ocrNotes?: string;
  ocrProcessedAt?: string;
  status: PaymentSubmissionStatus;
  adminStatus?: 'Pending' | 'Approved' | 'Rejected' | 'Resubmission Required';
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
  reminderMinutes?: number[];
  createdAt: string;
  updatedAt?: string;
}

export interface MatchRoomDetails {
  matchId: string;
  tournamentId: string;
  tournamentName?: string;
  matchNumber?: number;
  map?: FreeFireMap;
  matchDate?: string;
  matchTime?: string;
  roomId: string;
  roomPassword: string;
  note?: string;
  published: boolean;
  publishedBy?: string;
  publishedAt?: string;
  participantUids?: string[];
  reminderMinutes?: number[];
  updatedAt: string;
}

export type MatchNotificationType =
  | 'room_published'
  | 'reminder_30m'
  | 'reminder_10m'
  | 'match_start'
  | 'match_updated'
  | 'match_cancelled'
  | 'custom';

export interface MatchNotification {
  id: string;
  userId: string;
  tournamentId: string;
  tournamentName: string;
  matchId: string;
  matchNumber: number;
  map: string;
  matchDate: string;
  matchTime?: string;
  notificationType: MatchNotificationType;
  title: string;
  message: string;
  scheduledAt: string;
  sentAt?: string;
  deliveryStatus: 'scheduled' | 'sent' | 'cancelled' | 'failed';
  channelInApp: 'delivered' | 'pending' | 'cancelled';
  channelEmailStatus: 'not_configured' | 'queued' | 'sent' | 'failed';
  channelPushStatus: 'not_granted' | 'sent' | 'pending' | 'unsupported';
  read: boolean;
  createdAt: string;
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
  published?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  recipientRole?: 'player' | 'admin';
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
