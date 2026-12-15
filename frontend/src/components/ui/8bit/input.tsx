import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ className, hasError = false, ...props }: InputProps) {
  return (
    <input
      {...props}
      className={cn(
        'w-full px-3.5 py-2.5 rounded-none border-2 bg-[#FBF5E9] text-sm font-retro-body text-[#1F1A17] placeholder:text-[#786B61] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1F1A17] disabled:opacity-50 disabled:bg-[#EADEC9]',
        hasError ? 'border-[#D93A2B]' : 'border-[#1F1A17]',
        className
      )}
    />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({ className, hasError = false, ...props }: TextareaProps) {
  return (
    <textarea
      {...props}
      className={cn(
        'w-full px-3.5 py-2.5 rounded-none border-2 bg-[#FBF5E9] text-sm font-retro-body text-[#1F1A17] placeholder:text-[#786B61] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1F1A17] disabled:opacity-50 disabled:bg-[#EADEC9]',
        hasError ? 'border-[#D93A2B]' : 'border-[#1F1A17]',
        className
      )}
    />
  );
}
