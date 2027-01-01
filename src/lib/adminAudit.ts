import { doc, setDoc } from 'firebase/firestore';
import { auth, db, makeSafeId } from './firebase';

export async function logAdminAction(
  action: string,
  targetType: string,
  summary: string,
  targetId?: string,
) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await setDoc(doc(db, 'auditLogs', makeSafeId('log')), {
      actorUid: user.uid,
      actorEmail: user.email || 'admin',
      action: action.slice(0, 80),
      targetType: targetType.slice(0, 60),
      ...(targetId ? { targetId: targetId.slice(0, 128) } : {}),
      summary: summary.slice(0, 400),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Audit log write failed:', err);
  }
}
