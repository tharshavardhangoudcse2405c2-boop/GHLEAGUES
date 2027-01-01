import type { PaymentSubmissionStatus, UtrMatchStatus } from './types';

export interface OcrVerificationResponse {
  extractedUtr: string;
  normalizedEntered: string;
  normalizedExtracted: string;
  extractedAmount: number | null;
  confidence: 'high' | 'medium' | 'low' | 'none';
  confidenceScore: number;
  matchStatus: UtrMatchStatus;
  amountMatch: boolean;
  suggestedPaymentStatus: PaymentSubmissionStatus;
  suggestedRegistrationPaymentStatus: string;
  suggestedRegistrationApprovalStatus: string;
  ocrNotes: string;
  processedAt: string;
  rawError?: string;
}

export async function runScreenshotOcr(params: {
  idToken: string;
  imageDataUrl: string;
  mimeType: string;
  enteredUtr: string;
  expectedAmount: number;
  submittedAmount: number;
}): Promise<OcrVerificationResponse> {
  const res = await fetch('/api/ocr/verify-utr', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      imageDataUrl: params.imageDataUrl,
      mimeType: params.mimeType,
      enteredUtr: params.enteredUtr,
      expectedAmount: params.expectedAmount,
      submittedAmount: params.submittedAmount,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'OCR verification service returned an error.');
  }
  return data as OcrVerificationResponse;
}
