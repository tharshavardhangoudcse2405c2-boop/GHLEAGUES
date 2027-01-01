import { AlertTriangle, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'gold';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  initialReason?: string;
  busy?: boolean;
  children?: ReactNode;
  onConfirm: (reason: string) => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  requireReason = false,
  reasonLabel = 'Reason (required)',
  reasonPlaceholder = 'Enter a clear reason...',
  initialReason = '',
  busy = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [reason, setReason] = useState(initialReason);
  const [err, setErr] = useState('');

  if (!open) return null;

  const confirmStyle =
    tone === 'danger'
      ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
      : tone === 'warning'
        ? 'bg-[#FB923C] hover:bg-[#EA580C] text-[#08080A]'
        : 'bg-[#F5B82E] hover:bg-[#E0A21B] text-[#08080A]';

  const handleSubmit = async () => {
    const trimmed = reason.trim();
    if (requireReason && trimmed.length < 3) {
      setErr('Please provide at least 3 characters.');
      return;
    }
    setErr('');
    await onConfirm(trimmed);
    setReason('');
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111114] border border-[#27272F] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                tone === 'danger'
                  ? 'bg-[#DC2626]/15 text-[#EF4444]'
                  : tone === 'warning'
                    ? 'bg-[#FB923C]/15 text-[#FB923C]'
                    : 'bg-[#F5B82E]/15 text-[#F5B82E]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7] leading-tight">{title}</h3>
              <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">{message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setErr('');
              onCancel();
            }}
            className="p-1 text-[#A1A1AA] hover:text-white shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {children}

        {requireReason && (
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">{reasonLabel}</label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (err) setErr('');
              }}
              placeholder={reasonPlaceholder}
              className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:outline-none focus:border-[#F5B82E]"
            />
          </div>
        )}

        {err && <div className="text-xs text-[#FCA5A5]">{err}</div>}

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setErr('');
              onCancel();
            }}
            className="px-4 py-2 text-xs font-medium border border-[#27272F] rounded-lg text-[#D4D4D8] hover:text-white disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmit()}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-45 ${confirmStyle}`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
