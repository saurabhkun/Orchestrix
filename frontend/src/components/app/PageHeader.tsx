import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/8bit/badge';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  tag?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, tag, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b-2 border-[#1F1A17]">
      <div className="space-y-1.5 min-w-0">
        {tag && (
          <Badge variant="secondary" font="mono">
            {tag}
          </Badge>
        )}
        <h1 className="font-pixel text-[28px] sm:text-[34px] font-bold text-[#1F1A17] leading-none">
          {title}
        </h1>
        {subtitle && (
          <p className="font-retro-body text-sm text-[#4D433C] leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </div>
  );
}
