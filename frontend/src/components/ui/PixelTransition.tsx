import type React from 'react';
import { useEffect, useRef } from 'react';

export type PixelTransitionPattern = 'random' | 'dither' | 'ripple' | 'wipe';
export type PixelTransitionAnimation = 'pop' | 'grow' | 'fade';

export interface PixelTransitionProps {
  firstContent: React.ReactNode;
  secondContent: React.ReactNode;
  gridSize?: number;
  pixelColor?: string;
  animationStepDuration?: number;
  pattern?: PixelTransitionPattern;
  randomness?: number;
  trigger?: 'hover' | 'click';
  active?: boolean;
  onActiveChange?: (active: boolean) => void;
  className?: string;
  style?: React.CSSProperties;
}

type Point = { x: number; y: number };
type Control = { go: (next: boolean, point: Point | null) => void; goal: () => number };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const hash = (x: number, y: number, seed: number) => {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1) ^ Math.imul(seed + 1, 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export default function PixelTransition({
  firstContent,
  secondContent,
  gridSize = 12,
  pixelColor = '#1F1A17',
  animationStepDuration = 0.25,
  pattern = 'dither',
  randomness = 0.25,
  trigger = 'click',
  active,
  onActiveChange,
  className = '',
  style,
}: PixelTransitionProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const firstRef = useRef<HTMLDivElement>(null);
  const secondRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<Control | null>(null);
  const pointRef = useRef<Point | null>(null);
  const initialRef = useRef(active ? 1 : 0);

  const settingsRef = useRef({
    gridSize: clamp(Math.round(gridSize), 4, 48),
    pixelColor,
    duration: Math.max(0.05, animationStepDuration),
    pattern,
    randomness: clamp(randomness, 0, 1),
  });

  useEffect(() => {
    settingsRef.current = {
      gridSize: clamp(Math.round(gridSize), 4, 48),
      pixelColor,
      duration: Math.max(0.05, animationStepDuration),
      pattern,
      randomness: clamp(randomness, 0, 1),
    };
  });

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!root || !canvas || !ctx) return undefined;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const state = {
      progress: 0,
      base: initialRef.current,
      goal: initialRef.current,
      shown: initialRef.current,
      seed: 1,
      dpr: 1,
    };
    let raf = 0;
    let last = 0;
    let alive = true;

    const show = (index: number) => {
      state.shown = index;
      if (firstRef.current) firstRef.current.style.visibility = index === 0 ? '' : 'hidden';
      if (secondRef.current) secondRef.current.style.visibility = index === 1 ? '' : 'hidden';
    };

    const draw = () => {
      const s = settingsRef.current;
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      const progress = state.progress;
      if (progress <= 0 || progress >= 1) return;

      const covering = progress < 0.5;
      const local = covering ? progress * 2 : progress * 2 - 1;
      const cols = s.gridSize;
      const cell = width / cols;
      const rows = Math.ceil(height / cell);
      const path = new Path2D();

      for (let row = 0; row < rows; row++) {
        const y0 = row * cell;
        for (let col = 0; col < cols; col++) {
          const x0 = col * cell;
          const noise = hash(col, row, state.seed);
          const delay =
            s.pattern === 'dither'
              ? (BAYER[(row & 3) * 4 + (col & 3)] + noise) / 16
              : (col / cols) * (1 - s.randomness) + noise * s.randomness;

          const activeBlock = local >= delay === covering;
          if (!activeBlock) continue;
          const left = Math.round(x0);
          const upper = Math.round(y0);
          path.rect(left, upper, Math.round(x0 + cell) - left, Math.round(y0 + cell) - upper);
        }
      }

      ctx.fillStyle = s.pixelColor;
      ctx.fill(path);
    };

    const paint = () => {
      const index = state.progress >= 0.5 ? 1 - state.base : state.base;
      if (index !== state.shown) show(index);
      draw();
    };

    const frame = (now: number) => {
      raf = 0;
      if (!alive) return;
      const s = settingsRef.current;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      const aim = state.goal === state.base ? 0 : 1;
      const step = reduce ? 1 : dt / (2 * s.duration);
      state.progress =
        aim > state.progress ? Math.min(aim, state.progress + step) : Math.max(aim, state.progress - step);
      const settled = state.progress === aim;
      if (settled && aim === 1) {
        state.base = 1 - state.base;
        state.progress = 0;
      }
      paint();
      if (!settled) raf = requestAnimationFrame(frame);
    };

    const go = (next: boolean) => {
      const goal = next ? 1 : 0;
      if (goal === state.goal) return;
      state.goal = goal;
      state.seed = Math.floor(Math.random() * 65536);
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };

    controlRef.current = { go, goal: () => state.goal };

    const resize = () => {
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(root.clientWidth * state.dpr));
      canvas.height = Math.max(1, Math.round(root.clientHeight * state.dpr));
      draw();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    resize();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      controlRef.current = null;
      resizeObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    if (active === undefined) return;
    controlRef.current?.go(active, pointRef.current);
    pointRef.current = null;
  }, [active]);

  const handleToggle = () => {
    if (trigger !== 'click') return;
    const next = controlRef.current?.goal() !== 1;
    if (active === undefined) controlRef.current?.go(next, null);
    onActiveChange?.(next);
  };

  return (
    <div
      ref={rootRef}
      className={`relative isolate w-full overflow-hidden rounded-none outline-none ${className}`}
      style={style}
      onClick={handleToggle}
    >
      <div ref={firstRef} className={initialRef.current === 0 ? '' : 'hidden'}>
        {firstContent}
      </div>
      <div
        ref={secondRef}
        className={`absolute inset-0 ${initialRef.current === 1 ? '' : ''}`}
        style={{ visibility: initialRef.current === 1 ? undefined : 'hidden' }}
      >
        {secondContent}
      </div>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-10 block h-full w-full"
        aria-hidden="true"
      />
    </div>
  );
}
