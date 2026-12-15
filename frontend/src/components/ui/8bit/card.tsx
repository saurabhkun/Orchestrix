import { type VariantProps, cva } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import {
  Card as ShadcnCard,
  CardAction as ShadcnCardAction,
  CardContent as ShadcnCardContent,
  CardDescription as ShadcnCardDescription,
  CardFooter as ShadcnCardFooter,
  CardHeader as ShadcnCardHeader,
  CardTitle as ShadcnCardTitle,
} from '@/components/ui/card';
import './styles/retro.css';

const cardVariants = cva('', {
  variants: {
    font: {
      normal: 'font-retro-body',
      retro: 'retro',
      mono: 'retro-mono',
    },
  },
  defaultVariants: {
    font: 'normal',
  },
});

export interface BitCardProps
  extends React.ComponentProps<'div'>,
    VariantProps<typeof cardVariants> {}

function Card({ className, font = 'normal', ...props }: BitCardProps) {
  return (
    <ShadcnCard
      {...props}
      className={cn(
        'relative rounded-none border-2 border-[#1F1A17] bg-[#FBF5E9] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] py-0 gap-0',
        cardVariants({ font }),
        className
      )}
    />
  );
}

function CardHeader({ className, font = 'normal', ...props }: BitCardProps) {
  return (
    <ShadcnCardHeader
      className={cn(cardVariants({ font }), className)}
      {...props}
    />
  );
}

function CardTitle({ className, font = 'retro', ...props }: BitCardProps) {
  return (
    <ShadcnCardTitle
      className={cn(cardVariants({ font }), className)}
      {...props}
    />
  );
}

function CardDescription({ className, font = 'normal', ...props }: BitCardProps) {
  return (
    <ShadcnCardDescription
      className={cn(cardVariants({ font }), className)}
      {...props}
    />
  );
}

function CardAction({ className, font = 'normal', ...props }: BitCardProps) {
  return (
    <ShadcnCardAction
      className={cn(cardVariants({ font }), className)}
      {...props}
    />
  );
}

function CardContent({ className, font = 'normal', ...props }: BitCardProps) {
  return (
    <ShadcnCardContent
      className={cn('flex-1', cardVariants({ font }), className)}
      {...props}
    />
  );
}

function CardFooter({ className, font = 'normal', ...props }: BitCardProps) {
  return (
    <ShadcnCardFooter
      data-slot="card-footer"
      className={cn(cardVariants({ font }), className)}
      {...props}
    />
  );
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
};
