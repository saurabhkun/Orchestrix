import type { SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export function Select({ className, hasError = false, children, ...props }: SelectProps) {
  return (
    <div className="relative w-full">
      <select
        {...props}
        className={cn(
          'w-full appearance-none pl-3.5 pr-9 py-2.5 rounded-none border-2 bg-[#FBF5E9] text-sm font-retro-body font-semibold text-[#1F1A17] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1F1A17] disabled:opacity-50 cursor-pointer',
          hasError ? 'border-[#D93A2B]' : 'border-[#1F1A17]',
          className
        )}
      >
        {children}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#1F1A17]"
      />
    </div>
  );
}
