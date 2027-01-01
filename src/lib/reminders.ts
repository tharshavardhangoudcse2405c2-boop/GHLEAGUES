/**
 * Asia/Kolkata (IST, UTC+05:30) timezone helpers for match scheduling,
 * automatic reminders, and live countdown timers.
 */

export const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Parses a matchDate (YYYY-MM-DD) and matchTime (e.g. "19:30", "19:30 IST", "7:30 PM")
 * into a concrete UTC Date representing that wall-clock time in Asia/Kolkata (+05:30).
 */
export function parseMatchStartIST(matchDate?: string, matchTime?: string): Date | null {
  if (!matchDate) return null;
  const dateMatch = matchDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dateMatch) {
    const fallback = new Date(matchDate);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }

  let hours = 19;
  let minutes = 30;
  if (matchTime) {
    const t = matchTime.trim().toUpperCase().replace(/\bIST\b/g, '').trim();
    const ampmMatch = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
    const hmMatch = t.match(/^(\d{1,2}):(\d{2})/);
    if (ampmMatch) {
      let h = Number(ampmMatch[1]);
      minutes = Number(ampmMatch[2]);
      if (ampmMatch[3] === 'PM' && h < 12) h += 12;
      if (ampmMatch[3] === 'AM' && h === 12) h = 0;
      hours = h;
    } else if (hmMatch) {
      hours = Number(hmMatch[1]);
      minutes = Number(hmMatch[2]);
    }
  }

  const hh = String(Math.min(23, Math.max(0, hours))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, minutes))).padStart(2, '0');
  const iso = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${hh}:${mm}:00+05:30`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatISTDateTime(date: Date | string | null | undefined): string {
  if (!date) return 'TBD';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return String(date);
  return d.toLocaleString('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }) + ' IST';
}

export function formatCountdown(target: Date | null, nowMs: number = Date.now()): {
  label: string;
  isLive: boolean;
  isPast: boolean;
  msRemaining: number;
} {
  if (!target) {
    return { label: 'TIME TBD', isLive: false, isPast: false, msRemaining: Infinity };
  }
  const diff = target.getTime() - nowMs;
  if (diff <= 0 && diff > -45 * 60 * 1000) {
    return { label: 'MATCH LIVE NOW', isLive: true, isPast: false, msRemaining: 0 };
  }
  if (diff <= -45 * 60 * 1000) {
    return { label: 'COMPLETED', isLive: false, isPast: true, msRemaining: diff };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hh = String(hrs).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return {
    label: days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`,
    isLive: false,
    isPast: false,
    msRemaining: diff,
  };
}

export function buildRoomNotificationBody(params: {
  tournamentName: string;
  matchNumber: number;
  map: string;
  matchDate: string;
  matchTime: string;
  roomId: string;
  roomPassword: string;
  heading?: string;
}): string {
  return [
    params.heading || 'GH LEAGUES – MATCH REMINDER',
    '',
    'Your tournament match is approaching!',
    '',
    `Tournament: ${params.tournamentName}`,
    `Match: Match ${String(params.matchNumber).padStart(2, '0')}`,
    `Map: ${params.map}`,
    `Date: ${params.matchDate}`,
    `Time: ${params.matchTime || 'TBD'} (IST)`,
    '',
    `ROOM ID: ${params.roomId}`,
    `PASSWORD: ${params.roomPassword}`,
    '',
    'Please join the room before the match starts.',
    '',
    'GOOD LUCK AND BOOYAH!',
  ].join('\n');
}

export function makeReminderDedupeId(
  matchId: string,
  userId: string,
  reminderType: string,
): string {
  return `${matchId}_${userId}_${reminderType}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export async function showBrowserNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, { body, tag: title.slice(0, 40) });
    return true;
  } catch {
    return false;
  }
}
