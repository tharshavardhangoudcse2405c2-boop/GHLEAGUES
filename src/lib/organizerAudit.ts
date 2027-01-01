import { doc, setDoc } from 'firebase/firestore';
import { auth, db, makeSafeId } from './firebase';

/**
 * Records an immutable organizer activity log entry readable only by Super Admin.
 */
export async function logOrganizerAction(
  action: string,
  targetType: string,
  summary: string,
  options?: { targetId?: string; tournamentId?: string; actorName?: string },
) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const id = makeSafeId('olog');
    await setDoc(doc(db, 'organizerLogs', id), {
      actorUid: user.uid,
      actorEmail: (user.email || '').slice(0, 160),
      actorName: (options?.actorName || user.displayName || '').slice(0, 80),
      action: action.slice(0, 80),
      targetType: targetType.slice(0, 60),
      targetId: (options?.targetId || '').slice(0, 128),
      tournamentId: (options?.tournamentId || '').slice(0, 128),
      summary: summary.slice(0, 400),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Organizer activity log warning:', err);
  }
}
