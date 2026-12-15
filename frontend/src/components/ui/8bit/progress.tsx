import { Progress as UiProgress, ProgressIndicator } from '@ui-sdk/react/progress';
import { type VariantProps, cva } from 'class-variance-authority';
import { motion, useReducedMotion } from 'framer-motion';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import './styles/retro.css';

const progressVariants = cva('', {
  variants: {
    variant: {
      default: '',
      retro: 'retro',
    },
    font: {
      normal: 'font-retro-body',
      retro: 'retro',
      mono: 'retro-mono',
    },
  },
  defaultVariants: {
    variant: 'retro',
    font: 'mono',
  },
});

const RETRO_SQUARES = 20;
const SQUARE_KEYS = Array.from(
  { length: RETRO_SQUARES },
  (_, index) => `square-${index}`
);

type UiProgressProps = ComponentProps<typeof UiProgress>;

export interface BitProgressProps
  extends Omit<
      UiProgressProps,
      'children' | 'className' | 'getValueLabel' | 'value'
    >,
    VariantProps<typeof progressVariants> {
  className?: string;
  getValueLabel?: (value: number, max: number) => string;
  progressBg?: string;
  value?: number | null;
}

function percentOf(value: number | null | undefined, min = 0, max = 100) {
  if (value === null || value === undefined || max <= min) {
    return 0;
  }
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

function RetroSquares({
  filled,
  progressBg,
}: {
  filled: number;
  progressBg?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      className="flex h-full w-full items-stretch gap-[2px] px-[2px] py-[2px]"
      data-slot="progress-indicator"
      data-variant="retro"
    >
      {SQUARE_KEYS.map((key, index) => {
        const isFilled = index < filled;
        if (!isFilled) {
          return <div key={key} className="h-full flex-1 bg-transparent" />;
        }
        return (
          <motion.div
            key={key}
            initial={prefersReducedMotion ? false : { opacity: 0, scaleY: 0.35 }}
            whileInView={{ opacity: 1, scaleY: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              duration: 0.12,
              delay: prefersReducedMotion ? 0 : index * 0.025,
              ease: 'linear',
            }}
            className={cn(
              'h-full flex-1',
              progressBg || 'bg-[#FF6B35]'
            )}
          />
        );
      })}
    </div>
  );
}

function Progress({
  className,
  font = 'mono',
  variant = 'retro',
  value,
  progressBg,
  getValueLabel,
  min,
  max,
  ...props
}: BitProgressProps) {
  const filledSquares = Math.round(
    (percentOf(value, min, max) / 100) * RETRO_SQUARES
  );

  return (
    <UiProgress
      {...props}
      className={cn(
        'relative w-full h-5 border-2 border-[#1F1A17] bg-[#EADEC9] overflow-hidden rounded-none',
        progressVariants({ font, variant }),
        className
      )}
      getValueLabel={
        getValueLabel
          ? (current, details) => getValueLabel(current ?? 0, details.max)
          : undefined
      }
      max={max}
      min={min}
      value={value ?? null}
    >
      {variant === 'retro' ? (
        <RetroSquares filled={filledSquares} progressBg={progressBg} />
      ) : (
        <ProgressIndicator
          className={cn(
            'h-full transition-all data-indeterminate:w-0',
            progressBg || 'bg-[#FF6B35]'
          )}
        />
      )}
    </UiProgress>
  );
}

export { Progress };
