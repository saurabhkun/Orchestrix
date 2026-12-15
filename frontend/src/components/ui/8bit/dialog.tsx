import { useEffect, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from './button';
import { cn } from '@/lib/utils';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  maxWidthClass?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'max-w-lg',
}: DialogProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1A17]/65 p-4 overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full bg-[#FBF5E9] border-2 border-[#1F1A17] shadow-[6px_6px_0_0_#1F1A17] my-8 max-h-[90vh] flex flex-col',
          maxWidthClass
        )}
      >
        <div className="px-5 py-4 bg-[#EADEC9] border-b-2 border-[#1F1A17] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="dialog-title" className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-tight">
              {title}
            </h2>
            {description && (
              <p className="font-retro-body text-xs text-[#4D433C] mt-1">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 border-2 border-[#1F1A17] bg-[#FBF5E9] hover:bg-[#FF6B35] text-[#1F1A17] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </motion.div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmVariant?: 'destructive' | 'default';
  loading?: boolean;
  error?: string | null;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  confirmVariant = 'destructive',
  loading = false,
  error = null,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <div className="space-y-4">
        <p className="font-retro-body text-sm text-[#1F1A17] leading-relaxed">
          {message}
        </p>

        {error && (
          <div
            role="alert"
            className="p-3 border-2 border-[#1F1A17] border-l-[6px] border-l-[#D93A2B] bg-[#FDE6E2] text-xs font-semibold text-[#1F1A17]"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t-2 border-[#1F1A17]">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={confirmVariant}
            size="sm"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Working...' : confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
