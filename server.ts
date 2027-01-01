import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

// Initialize Firebase Admin strictly for IAM-free verifyIdToken()
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const BOOTSTRAPPED_ADMIN_EMAILS = new Set<string>([
  'harshmamju768@gmail.com',
  ...(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
]);

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function isUserAdmin(user?: DecodedIdToken): boolean {
  if (!user || !user.email || !user.email_verified) return false;
  return BOOTSTRAPPED_ADMIN_EMAILS.has(user.email.toLowerCase());
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!isUserAdmin(req.user)) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

// Public application payment mode info
app.get('/api/config/status', (_req, res) => {
  res.json({
    paymentMode: 'manual_upi_qr',
  });
});

// Server-side Free Fire scoring calculator (authoritative validation)
const ScoringRulesSchema = z.object({
  placementPoints: z.record(z.string(), z.number().min(0).max(100)),
  killPointsPerKill: z.number().min(0).max(20),
  booyahBonus: z.number().min(0).max(50),
});

const ScoreSubmissionSchema = z.object({
  scoringRules: ScoringRulesSchema,
  entries: z
    .array(
      z.object({
        teamId: z.string().min(1).max(128),
        teamName: z.string().min(1).max(60),
        placement: z.number().int().min(1).max(100),
        kills: z.number().int().min(0).max(100),
        booyah: z.boolean(),
      }),
    )
    .min(1)
    .max(48),
});

app.post('/api/scoring/calculate', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const parsed = ScoreSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid match scoring payload.', details: parsed.error.flatten() });
    return;
  }

  const { scoringRules, entries } = parsed.data;
  const seenTeams = new Set<string>();
  const seenPlacements = new Set<number>();
  let booyahCount = 0;

  for (const entry of entries) {
    if (seenTeams.has(entry.teamId)) {
      res.status(400).json({ error: `Duplicate result submission detected for team "${entry.teamName}".` });
      return;
    }
    seenTeams.add(entry.teamId);

    if (seenPlacements.has(entry.placement)) {
      res.status(400).json({ error: `Multiple teams cannot share placement #${entry.placement} in the same match.` });
      return;
    }
    seenPlacements.add(entry.placement);

    if (entry.booyah) booyahCount += 1;
  }

  if (booyahCount > 1) {
    res.status(400).json({ error: 'Only one team can receive the Booyah bonus per match.' });
    return;
  }

  const calculated = entries.map((entry) => {
    const placementPts = scoringRules.placementPoints[String(entry.placement)] ?? 0;
    const killPts = entry.kills * scoringRules.killPointsPerKill;
    const booyahPts = entry.booyah ? scoringRules.booyahBonus : 0;
    const totalPts = placementPts + killPts + booyahPts;
    return {
      ...entry,
      placementPoints: placementPts,
      killPoints: killPts,
      booyahPoints: booyahPts,
      totalPoints: totalPts,
    };
  });

  calculated.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (a.booyah !== b.booyah) return a.booyah ? -1 : 1;
    if (b.kills !== a.kills) return b.kills - a.kills;
    return a.placement - b.placement;
  });

  res.json({ results: calculated });
});

// Mount Vite in dev or serve production dist bundle
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GH LEAGUES server listening on port ${PORT}`);
  });
}

startServer();
