import { Button as UiButton } from '@ui-sdk/react/button';
import { type VariantProps, cva } from 'class-variance-authority';
import type {
  ButtonHTMLAttributes,
  ComponentProps,
  MouseEvent,
  Ref,
} from 'react';
import { asChildProps } from './lib/compat';
import { cn } from '@/lib/utils';
import './styles/retro.css';

const baseButtonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-none text-sm font-bold whitespace-nowrap outline-none border-2 border-[#1F1A17] transition-transform duration-75 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1A17] [&_svg]:pointer-events-none [&_svg]:shrink-0 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default:
          'bg-[#FF6B35] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] hover:-translate-y-0.5 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none',
        destructive:
          'bg-[#D93A2B] text-[#FBF5E9] shadow-[4px_4px_0_0_#1F1A17] hover:-translate-y-0.5 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none',
        outline:
          'bg-[#FBF5E9] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] hover:bg-[#F3E9D7] hover:-translate-y-0.5 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none',
        secondary:
          'bg-[#B8A1FF] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] hover:-translate-y-0.5 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none',
        success:
          'bg-[#A8D5A2] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] hover:-translate-y-0.5 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none',
        ghost:
          'border-transparent shadow-none bg-transparent text-[#1F1A17] hover:bg-[#EADEC9]',
        link: 'border-transparent shadow-none bg-transparent text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B]',
      },
      size: {
        default: 'h-10 px-5 py-2',
        sm: 'h-9 px-3.5 text-xs',
        lg: 'h-12 px-7 text-base',
        icon: 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

const buttonVariants = cva('', {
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

export interface BitButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof baseButtonVariants>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  ref?: Ref<HTMLButtonElement>;
  render?: ComponentProps<typeof UiButton>['render'];
}

function Button({
  asChild = false,
  render: renderProp,
  children,
  className,
  font = 'normal',
  onClick,
  size = 'default',
  type = 'button',
  variant = 'default',
  ...props
}: BitButtonProps) {
  const { render, children: content } = asChildProps(
    asChild,
    children,
    renderProp
  );

  return (
    <UiButton
      {...props}
      className={cn(
        baseButtonVariants({ variant, size }),
        buttonVariants({ font }),
        className
      )}
      data-size={size ?? 'default'}
      data-variant={variant ?? 'default'}
      onClick={onClick as ((event: MouseEvent<HTMLElement>) => void) | undefined}
      render={render}
      type={type}
    >
      {content}
    </UiButton>
  );
}

export { Button };
