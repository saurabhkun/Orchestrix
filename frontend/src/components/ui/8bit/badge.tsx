import { type VariantProps, cva } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { Badge as ShadcnBadge } from '@/components/ui/badge';
import './styles/retro.css';

const badgeVariants = cva('', {
  variants: {
    font: {
      normal: 'font-retro-body',
      retro: 'retro',
      mono: 'retro-mono',
    },
    variant: {
      default: 'bg-[#FF6B35] text-[#1F1A17] border-[#1F1A17]',
      secondary: 'bg-[#B8A1FF] text-[#1F1A17] border-[#1F1A17]',
      success: 'bg-[#A8D5A2] text-[#1F1A17] border-[#1F1A17]',
      destructive: 'bg-[#D93A2B] text-[#FBF5E9] border-[#1F1A17]',
      outline: 'bg-[#FBF5E9] text-[#1F1A17] border-[#1F1A17]',
    },
  },
  defaultVariants: {
    font: 'mono',
    variant: 'outline',
  },
});

export interface BitBadgeProps
  extends React.ComponentProps<'span'>,
    VariantProps<typeof badgeVariants> {}

function Badge({
  children,
  className,
  font = 'mono',
  variant = 'outline',
  ...props
}: BitBadgeProps) {
  return (
    <ShadcnBadge
      {...props}
      className={cn(
        'rounded-none border-2 border-[#1F1A17] shadow-[2px_2px_0_0_#1F1A17] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide',
        badgeVariants({ font, variant }),
        className
      )}
    >
      {children}
    </ShadcnBadge>
  );
}

export { Badge };
