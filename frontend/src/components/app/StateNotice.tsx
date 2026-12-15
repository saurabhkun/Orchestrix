import type { ReactNode } from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  return (
    <Card
      role="status"
      aria-live="polite"
      className="p-8 sm:p-12 text-center bg-[#FBF5E9] flex flex-col items-center justify-center gap-4"
    >
      <div className="flex items-center gap-1.5" aria-hidden="true">
        <span className="w-3 h-3 bg-[#FF6B35] border-2 border-[#1F1A17] animate-pulse" />
        <span className="w-3 h-3 bg-[#B8A1FF] border-2 border-[#1F1A17] animate-pulse" />
        <span className="w-3 h-3 bg-[#A8D5A2] border-2 border-[#1F1A17] animate-pulse" />
      </div>
      <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
        {message}
      </p>
    </Card>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Card className="p-8 sm:p-12 text-center bg-[#FBF5E9] flex flex-col items-center justify-center gap-3">
      <div className="w-11 h-11 border-2 border-[#1F1A17] bg-[#EADEC9] flex items-center justify-center text-[#1F1A17]">
        <Inbox size={20} aria-hidden="true" />
      </div>
      <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17]">{title}</h2>
      <p className="font-retro-body text-sm text-[#4D433C] max-w-md">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </Card>
  );
}

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="border-2 border-[#1F1A17] border-l-[6px] border-l-[#D93A2B] bg-[#FDE6E2] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={18} className="text-[#D93A2B] shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-retro-mono text-[11px] font-bold uppercase text-[#D93A2B]">
            Request error
          </p>
          <p className="font-retro-body text-sm font-semibold text-[#1F1A17] mt-0.5">
            {message}
          </p>
        </div>
      </div>

      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
