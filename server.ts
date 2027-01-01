import { GoogleGenAI } from '@google/genai';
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

// Shared server-side Gemini client
const geminiApiKey = process.env.GEMINI_API_KEY || '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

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
app.use(express.json({ limit: '2mb' }));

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

function normalizeUtrServer(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

// Public application config status (no secrets exposed)
app.get('/api/config/status', (_req, res) => {
  res.json({
    paymentMode: 'manual_upi_qr',
    ocrEnabled: Boolean(ai),
    emailConfigured: Boolean(process.env.SMTP_HOST),
    timezone: 'Asia/Kolkata',
  });
});

// Server-side AI Payment Screenshot OCR & UTR Comparison
const OcrVerifySchema = z.object({
  imageDataUrl: z.string().min(50).max(1_400_000),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']).optional(),
  enteredUtr: z.string().min(4).max(64),
  expectedAmount: z.number().min(0).max(1_000_000),
  submittedAmount: z.number().min(0).max(1_000_000),
});

app.post('/api/ocr/verify-utr', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = OcrVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid OCR verification request.', details: parsed.error.flatten() });
    return;
  }

  const { imageDataUrl, enteredUtr, expectedAmount, submittedAmount } = parsed.data;
  const dataUrlMatch = imageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!dataUrlMatch) {
    res.status(400).json({ error: 'Invalid screenshot image format. Upload PNG, JPG, JPEG, or WEBP.' });
    return;
  }

  const mimeType = dataUrlMatch[1] === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1];
  const base64Data = dataUrlMatch[2];
  const normalizedEntered = normalizeUtrServer(enteredUtr);
  const amountMatch = Math.abs(submittedAmount - expectedAmount) < 0.01;
  const processedAt = new Date().toISOString();

  if (!ai) {
    res.json({
      extractedUtr: '',
      normalizedEntered,
      normalizedExtracted: '',
      extractedAmount: null,
      confidence: 'none',
      confidenceScore: 0,
      matchStatus: 'UNREADABLE',
      amountMatch,
      suggestedPaymentStatus: 'Manual Review',
      suggestedRegistrationPaymentStatus: 'Manual Review',
      suggestedRegistrationApprovalStatus: 'Payment Pending Verification',
      ocrNotes: 'Automated OCR service is not configured on the server; sent for admin manual review.',
      processedAt,
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a strict financial receipt OCR reader for Indian UPI payment screenshots (PhonePe, Google Pay, Paytm, BHIM, Amazon Pay, bank apps). ' +
        'Your ONLY job is to read text visibly printed on the image. ' +
        'NEVER invent, guess, autocomplete, or infer missing digits of a UTR / UPI Transaction Reference / RRN number. ' +
        'If the UTR / Ref ID is blurry, cropped, partially obscured, ambiguous, or missing, return readable=false, extractedUtr="", and confidence="low" or "none". ' +
        'Only return confidence="high" when every single character of the UTR is unmistakably sharp and clear.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text:
            'Extract the UPI UTR / Transaction Reference ID / RRN (usually a 12-digit number labeled "UTR", "UPI Ref No.", "UPI transaction ID", or "Transaction ID"), ' +
            'plus the paid INR amount shown on this screenshot. Return JSON strictly matching the schema. Do not compare against any expected value or guess unreadable characters.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            readable: { type: 'boolean', description: 'True only if the UTR/Ref ID is clearly visible and legible.' },
            extractedUtr: { type: 'string', description: 'Exact UTR/UPI Ref ID read from the image, or empty string if unreadable.' },
            extractedAmount: { type: ['number', 'null'], description: 'INR amount paid shown in the screenshot, or null if unclear.' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low', 'none'] },
            confidenceScore: { type: 'integer', description: 'Integer 0 to 100 indicating OCR legibility confidence.' },
            notes: { type: 'string', description: 'Short factual note about what label was read or why unreadable.' },
          },
          required: ['readable', 'extractedUtr', 'extractedAmount', 'confidence', 'confidenceScore', 'notes'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    let ocr: {
      readable: boolean;
      extractedUtr: string;
      extractedAmount: number | null;
      confidence: 'high' | 'medium' | 'low' | 'none';
      confidenceScore: number;
      notes: string;
    };
    try {
      ocr = JSON.parse(rawText);
    } catch {
      ocr = {
        readable: false,
        extractedUtr: '',
        extractedAmount: null,
        confidence: 'none',
        confidenceScore: 0,
        notes: 'Could not parse OCR output; routed to manual review.',
      };
    }

    const normalizedExtracted = normalizeUtrServer(ocr.extractedUtr || '');
    const confidenceScore = Math.max(0, Math.min(100, Number(ocr.confidenceScore) || 0));
    const hasReliableRead =
      ocr.readable === true &&
      normalizedExtracted.length >= 6 &&
      (ocr.confidence === 'high' || ocr.confidence === 'medium') &&
      confidenceScore >= 70;

    // Also inspect amount shown on screenshot if confidently extracted
    const screenshotAmountMismatch =
      ocr.extractedAmount !== null &&
      Number.isFinite(ocr.extractedAmount) &&
      Math.abs(ocr.extractedAmount - expectedAmount) >= 0.01;
    const effectiveAmountMatch = amountMatch && !screenshotAmountMismatch;

    if (!hasReliableRead) {
      res.json({
        extractedUtr: normalizedExtracted,
        normalizedEntered,
        normalizedExtracted,
        extractedAmount: ocr.extractedAmount,
        confidence: ocr.confidence || 'low',
        confidenceScore,
        matchStatus: 'UNREADABLE',
        amountMatch: effectiveAmountMatch,
        suggestedPaymentStatus: 'Manual Review',
        suggestedRegistrationPaymentStatus: 'Manual Review',
        suggestedRegistrationApprovalStatus: 'Payment Pending Verification',
        ocrNotes: ocr.notes || 'OCR could not reliably read the UTR. Routed to admin manual review.',
        processedAt,
      });
      return;
    }

    if (normalizedExtracted === normalizedEntered) {
      if (!effectiveAmountMatch) {
        res.json({
          extractedUtr: normalizedExtracted,
          normalizedEntered,
          normalizedExtracted,
          extractedAmount: ocr.extractedAmount,
          confidence: ocr.confidence,
          confidenceScore,
          matchStatus: 'MATCH',
          amountMatch: false,
          suggestedPaymentStatus: 'Amount Mismatch',
          suggestedRegistrationPaymentStatus: 'Amount Mismatch',
          suggestedRegistrationApprovalStatus: 'Payment Pending Verification',
          ocrNotes: `UTR matched (${normalizedExtracted}), but payment amount does not match expected entry fee (${expectedAmount}). Admin review required.`,
          processedAt,
        });
        return;
      }

      res.json({
        extractedUtr: normalizedExtracted,
        normalizedEntered,
        normalizedExtracted,
        extractedAmount: ocr.extractedAmount,
        confidence: ocr.confidence,
        confidenceScore,
        matchStatus: 'MATCH',
        amountMatch: true,
        suggestedPaymentStatus: 'Pending Admin Approval',
        suggestedRegistrationPaymentStatus: 'Pending Admin Approval',
        suggestedRegistrationApprovalStatus: 'Payment Pending Verification',
        ocrNotes: ocr.notes || `UTR matched (${normalizedExtracted}) with ${ocr.confidence} confidence. Pending final admin approval.`,
        processedAt,
      });
      return;
    }

    // Only auto-reject when confidence is unmistakably high (>= 85) and extracted UTR differs
    if (ocr.confidence === 'high' && confidenceScore >= 85) {
      res.json({
        extractedUtr: normalizedExtracted,
        normalizedEntered,
        normalizedExtracted,
        extractedAmount: ocr.extractedAmount,
        confidence: ocr.confidence,
        confidenceScore,
        matchStatus: 'MISMATCH',
        amountMatch: effectiveAmountMatch,
        suggestedPaymentStatus: 'Rejected',
        suggestedRegistrationPaymentStatus: 'Payment Rejected',
        suggestedRegistrationApprovalStatus: 'Payment Rejected',
        ocrNotes: `UTR mismatch: entered "${normalizedEntered}" vs screenshot "${normalizedExtracted}". Auto-rejected (${confidenceScore}% confidence).`,
        processedAt,
      });
      return;
    }

    // Medium confidence difference -> flag mismatch for admin manual review rather than harsh auto-reject
    res.json({
      extractedUtr: normalizedExtracted,
      normalizedEntered,
      normalizedExtracted,
      extractedAmount: ocr.extractedAmount,
      confidence: ocr.confidence,
      confidenceScore,
      matchStatus: 'UNREADABLE',
      amountMatch: effectiveAmountMatch,
      suggestedPaymentStatus: 'Manual Review',
      suggestedRegistrationPaymentStatus: 'Manual Review',
      suggestedRegistrationApprovalStatus: 'Payment Pending Verification',
      ocrNotes: `Screenshot UTR "${normalizedExtracted}" differs from entered "${normalizedEntered}", but OCR confidence is ${confidenceScore}% (below auto-reject threshold). Routed to admin manual review.`,
      processedAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'OCR verification failed.';
    console.error('OCR verify error:', message);
    res.status(502).json({ error: `OCR service error: ${message}` });
  }
});

// Asia/Kolkata (IST) Match Reminder Evaluator Endpoint
const EvaluateRemindersSchema = z.object({
  matches: z
    .array(
      z.object({
        matchId: z.string().min(1).max(128),
        matchDate: z.string().min(1).max(40),
        matchTime: z.string().max(40).optional(),
        status: z.string().max(40),
        reminderMinutes: z.array(z.number().int().min(0).max(1440)).max(6).optional(),
      }),
    )
    .max(100),
});

app.post('/api/reminders/evaluate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = EvaluateRemindersSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reminder evaluation payload.' });
    return;
  }

  const nowMs = Date.now();
  const due: Array<{ matchId: string; reminderType: string; scheduledAt: string; minutesBefore: number }> = [];

  for (const m of parsed.data.matches) {
    if (m.status === 'Cancelled' || m.status === 'Completed' || m.status === 'Results Published') continue;
    const dateMatch = m.matchDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!dateMatch) continue;
    let hours = 19;
    let minutes = 30;
    if (m.matchTime) {
      const cleaned = m.matchTime.trim().toUpperCase().replace(/\bIST\b/g, '').trim();
      const ampm = cleaned.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
      const hm = cleaned.match(/^(\d{1,2}):(\d{2})/);
      if (ampm) {
        let h = Number(ampm[1]);
        minutes = Number(ampm[2]);
        if (ampm[3] === 'PM' && h < 12) h += 12;
        if (ampm[3] === 'AM' && h === 12) h = 0;
        hours = h;
      } else if (hm) {
        hours = Number(hm[1]);
        minutes = Number(hm[2]);
      }
    }
    const startMs = new Date(
      `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+05:30`,
    ).getTime();
    if (Number.isNaN(startMs)) continue;

    const offsets = m.reminderMinutes && m.reminderMinutes.length ? m.reminderMinutes : [30, 10, 0];
    for (const mins of offsets) {
      const triggerMs = startMs - mins * 60 * 1000;
      // Due if trigger time has passed and match is not more than 45 min old
      if (nowMs >= triggerMs && nowMs <= startMs + 45 * 60 * 1000) {
        const type = mins === 0 ? 'match_start' : mins === 30 ? 'reminder_30m' : mins === 10 ? 'reminder_10m' : `reminder_${mins}m`;
        due.push({
          matchId: m.matchId,
          reminderType: type,
          scheduledAt: new Date(triggerMs).toISOString(),
          minutesBefore: mins,
        });
      }
    }
  }

  res.json({
    timezone: 'Asia/Kolkata',
    evaluatedAt: new Date(nowMs).toISOString(),
    emailConfigured: Boolean(process.env.SMTP_HOST),
    due,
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
