import {
  TabsList as UiTabsList,
  TabsPanel as UiTabsPanel,
  TabsTab as UiTabsTab,
  Tabs as UiTabs,
} from '@ui-sdk/react/tabs';
import { type VariantProps, cva } from 'class-variance-authority';
import type * as React from 'react';
import { useCallback, useRef, useState } from 'react';
import { asChildProps } from './lib/compat';
import { cn } from '@/lib/utils';
import './styles/retro.css';

const tabsVariants = cva('', {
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

type UiTabsProps = React.ComponentProps<typeof UiTabs<string>>;

export interface BitTabsProps
  extends Omit<
      UiTabsProps,
      'className' | 'defaultValue' | 'onValueChange' | 'value'
    >,
    VariantProps<typeof tabsVariants> {
  activationMode?: 'automatic' | 'manual';
  asChild?: boolean;
  className?: string;
  defaultValue?: string;
  onValueChange?: (value: string, details?: unknown) => void;
  value?: string;
}

const WHITESPACE = /\s+/g;

function normalize(text: string | null | undefined) {
  return (text ?? '').replace(WHITESPACE, ' ').trim().toLowerCase();
}

function tabValue(root: HTMLElement | null, next: string) {
  const tabs = Array.from(
    root?.querySelectorAll<HTMLElement>('[data-tab-value]') ?? []
  ).filter((tab) => tab.closest("[data-slot='tabs']") === root);
  if (tabs.length === 0) {
    return next;
  }
  const byValue = tabs.find((tab) => tab.dataset.tabValue === next);
  if (byValue) {
    return next;
  }
  const wanted = normalize(next);
  const names = tabs.map((tab) => ({
    name: normalize(tab.getAttribute('aria-label') ?? tab.textContent),
    value: tab.dataset.tabValue,
  }));
  const exact = names.filter((tab) => tab.name === wanted);
  const starts = names.filter((tab) => tab.name.startsWith(`${wanted} `));
  const [found] = exact.length === 1 ? exact : starts;
  return exact.length === 1 || starts.length === 1 ? found.value : undefined;
}

function Tabs({
  activation,
  activationMode,
  asChild,
  render: renderProp,
  children,
  className,
  defaultValue,
  font = 'normal',
  onValueChange,
  ref,
  value,
  ...props
}: BitTabsProps) {
  const { render, children: content } = asChildProps(
    asChild,
    children as React.ReactNode,
    renderProp
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mergedRef = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node;
      if (typeof ref === 'function') {
        return ref(node);
      }
      if (ref) {
        ref.current = node;
        return () => {
          ref.current = null;
        };
      }
    },
    [ref]
  );

  const [uncontrolled, setUncontrolled] = useState<string | null | undefined>(
    defaultValue
  );
  const controlled = value !== undefined;
  const sdkHoldsValue = !controlled && uncontrolled === undefined;

  const handleValueChange = useCallback(
    (next: string | null, details?: { cancel?: () => void }) => {
      const mapped = next === null ? null : tabValue(rootRef.current, next);
      if (sdkHoldsValue && mapped !== next) {
        details?.cancel?.();
      }
      if (mapped === undefined) {
        return;
      }
      if (!controlled) {
        setUncontrolled(mapped);
      }
      onValueChange?.(mapped ?? '', details);
    },
    [controlled, onValueChange, sdkHoldsValue]
  );

  let rootValue: string | null | undefined = uncontrolled;
  if (controlled) {
    rootValue = value || null;
  }

  return (
    <UiTabs<string>
      {...props}
      activation={activation ?? activationMode}
      className={cn('flex flex-col gap-0 relative', tabsVariants({ font }), className)}
      data-slot="tabs"
      onValueChange={handleValueChange}
      ref={mergedRef}
      render={render}
      value={rootValue}
    >
      {content}
    </UiTabs>
  );
}

type UiListProps = React.ComponentProps<typeof UiTabsList>;

export interface BitTabsListProps extends Omit<UiListProps, 'className'> {
  asChild?: boolean;
  className?: string;
}

function TabsList({
  asChild,
  render: renderProp,
  className,
  children,
  ...props
}: BitTabsListProps) {
  const { render, children: content } = asChildProps(
    asChild,
    children as React.ReactNode,
    renderProp
  );
  return (
    <UiTabsList
      {...props}
      className={cn(
        'inline-flex flex-wrap items-center gap-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] p-1.5 rounded-none',
        className
      )}
      render={render}
    >
      {content}
    </UiTabsList>
  );
}

type UiTabProps = React.ComponentProps<typeof UiTabsTab>;

export interface BitTabsTriggerProps extends Omit<UiTabProps, 'className'> {
  asChild?: boolean;
  className?: string;
}

function TabsTrigger({
  asChild,
  render: renderProp,
  className,
  children,
  value,
  ...props
}: BitTabsTriggerProps) {
  const { render, children: content } = asChildProps(
    asChild,
    children as React.ReactNode,
    renderProp
  );
  return (
    <UiTabsTab
      className={cn(
        'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold whitespace-nowrap rounded-none border-2 border-transparent text-[#4D433C] hover:text-[#1F1A17] hover:bg-[#EADEC9] data-selected:bg-[#FF6B35] data-selected:text-[#1F1A17] data-selected:border-[#1F1A17] data-selected:shadow-[2px_2px_0_0_#1F1A17] transition-colors cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-[#1F1A17] retro-mono',
        className
      )}
      data-tab-value={value}
      render={render}
      value={value}
      {...props}
    >
      {content}
    </UiTabsTab>
  );
}

type UiPanelProps = React.ComponentProps<typeof UiTabsPanel>;

export interface BitTabsContentProps extends Omit<UiPanelProps, 'className'> {
  asChild?: boolean;
  className?: string;
  forceMount?: boolean;
}

function TabsContent({
  asChild,
  render: renderProp,
  children,
  className,
  forceMount,
  keepMounted,
  ...props
}: BitTabsContentProps) {
  const { render, children: content } = asChildProps(
    asChild,
    children as React.ReactNode,
    renderProp
  );
  return (
    <UiTabsPanel
      className={cn('outline-none', className)}
      keepMounted={keepMounted ?? forceMount}
      render={render}
      {...props}
    >
      {content}
    </UiTabsPanel>
  );
}

export { Tabs, TabsList, TabsContent, TabsTrigger };
