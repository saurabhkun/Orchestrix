import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center justify-center border-2 border-[#1F1A17] px-2.5 py-0.5 text-xs font-bold w-fit whitespace-nowrap shrink-0 gap-1 transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[#FF6B35] text-[#1F1A17]',
        secondary: 'bg-[#B8A1FF] text-[#1F1A17]',
        destructive: 'bg-[#D93A2B] text-[#FBF5E9]',
        outline: 'bg-[#FBF5E9] text-[#1F1A17]',
        success: 'bg-[#A8D5A2] text-[#1F1A17]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge };
