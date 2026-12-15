import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from 'react';

const CARD =
  'group relative block w-full overflow-hidden rounded-none isolate outline-none select-none [-webkit-tap-highlight-color:transparent] [&>:not(canvas)]:relative [&>:not(canvas)]:z-[1] bg-[#FBF5E9] border-2 border-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17]';

export interface PixelCardProps {
  colors?: string | string[];
  gap?: number;
  speed?: number;
  pixelSize?: number;
  shape?: 'square' | 'circle' | 'diamond';
  origin?: 'center' | 'pointer';
  revealDuration?: number;
  spotlight?: number;
  opacity?: number;
  fade?: number;
  trigger?: 'hover' | 'click' | 'always';
  clickPulse?: boolean;
  intro?: boolean;
  introDelay?: number;
  noFocus?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

interface Settings {
  colors: string[];
  gap: number;
  speed: number;
  pixelSize: number;
  shape: number;
  origin: string;
  revealDuration: number;
  spotlight: number;
  opacity: number;
  fade: number;
  trigger: string;
  clickPulse: boolean;
  intro: boolean;
  introDelay: number;
}

interface Pulse {
  x: number;
  y: number;
  radius: number;
  power: number;
}

interface Engine {
  onFocus: (event: FocusEvent<HTMLDivElement>) => void;
  onBlur: (event: FocusEvent<HTMLDivElement>) => void;
  wake: () => void;
  sync: () => void;
}

const DEFAULT_COLORS = ['#FF6B35', '#B8A1FF', '#A8D5A2'];
const SHAPES: Record<string, number> = { square: 0, circle: 1, diamond: 2 };
const TRIGGERS = ['hover', 'click', 'always'];
const APPEAR = 0.24;
const EXIT = 0.2;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const toList = (value: string | string[] | undefined): string[] =>
  (Array.isArray(value) ? value : String(value ?? '').split(',')).map((c) => c.trim()).filter(Boolean);

export default function PixelCard({
  colors,
  gap = 8,
  speed = 28,
  pixelSize = 4,
  shape = 'square',
  origin = 'pointer',
  revealDuration = 420,
  spotlight = 0.35,
  opacity = 0.35,
  fade = 0.2,
  trigger = 'hover',
  clickPulse = false,
  intro = false,
  introDelay = 0,
  noFocus = false,
  className = '',
  style,
  children,
}: PixelCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const palette = colors ? toList(colors) : DEFAULT_COLORS;

  const nextSettings: Settings = {
    colors: palette.length ? palette : DEFAULT_COLORS,
    gap: Math.max(4, gap),
    speed: clamp(speed, 0, 100),
    pixelSize: Math.max(1, pixelSize),
    shape: SHAPES[shape] ?? 0,
    origin,
    revealDuration: Math.max(50, revealDuration),
    spotlight: clamp(spotlight, 0, 1),
    opacity: clamp(opacity, 0, 1),
    fade: clamp(fade, 0, 1),
    trigger: TRIGGERS.includes(trigger) ? trigger : 'hover',
    clickPulse,
    intro,
    introDelay: Math.max(0, introDelay),
  };

  const settingsRef = useRef<Settings>(nextSettings);
  const [active, setActive] = useState(false);

  useEffect(() => {
    settingsRef.current = nextSettings;
    engineRef.current?.sync();
    engineRef.current?.wake();
  });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const state = {
      alive: true,
      raf: 0,
      last: 0,
      time: 0,
      visible: true,
      width: 0,
      height: 0,
      ratio: 1,
      key: '',
      count: 0,
      x: new Float32Array(0),
      y: new Float32Array(0),
      tint: new Uint8Array(0),
      size: new Float32Array(0),
      phase: new Float32Array(0),
      rate: new Float32Array(0),
      jitter: new Float32Array(0),
      presence: new Float32Array(0),
      delay: new Float32Array(0),
      mask: new Float32Array(0),
      maskKey: '',
      mode: '',
      active: false,
      changedAt: 0,
      originX: 0,
      originY: 0,
      maxDistance: 1,
      pointerX: 0,
      pointerY: 0,
      spotX: 0,
      spotY: 0,
      spotVX: 0,
      spotVY: 0,
      spotPower: 0,
      hovering: false,
      pulses: [] as Pulse[],
      dt: 1 / 60,
      releaseAt: -1,
      introAt: -1,
    };

    const schedule = () => {
      const s = settingsRef.current;
      const span = s.revealDuration / 1000;
      let far = 1;
      for (let i = 0; i < state.count; i++) {
        far = Math.max(far, Math.hypot(state.x[i] - state.originX, state.y[i] - state.originY));
      }
      state.maxDistance = far;
      for (let i = 0; i < state.count; i++) {
        const distance = Math.hypot(state.x[i] - state.originX, state.y[i] - state.originY) / far;
        state.delay[i] = state.active
          ? distance * span * 0.8 + state.jitter[i] * span * 0.2
          : (1 - distance) * span * 0.4 + state.jitter[i] * span * 0.1;
      }
    };

    const build = () => {
      const s = settingsRef.current;
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const key = [width, height, ratio, s.gap, s.pixelSize, s.colors.join(',')].join('|');
      if (key === state.key) return;
      state.key = key;
      state.width = width;
      state.height = height;
      state.ratio = ratio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);

      const columns = Math.floor((width - 1) / s.gap) + 1;
      const rows = Math.floor((height - 1) / s.gap) + 1;
      const offsetX = (width - (columns - 1) * s.gap) / 2;
      const offsetY = (height - (rows - 1) * s.gap) / 2;
      const count = columns * rows;
      const previous = state.presence;
      state.count = count;
      state.x = new Float32Array(count);
      state.y = new Float32Array(count);
      state.tint = new Uint8Array(count);
      state.size = new Float32Array(count);
      state.phase = new Float32Array(count);
      state.rate = new Float32Array(count);
      state.jitter = new Float32Array(count);
      state.presence = new Float32Array(count);
      state.delay = new Float32Array(count);
      let i = 0;
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) {
          state.x[i] = offsetX + column * s.gap;
          state.y[i] = offsetY + row * s.gap;
          state.tint[i] = Math.floor(Math.random() * s.colors.length);
          state.size[i] = s.pixelSize;
          state.phase[i] = Math.random() * Math.PI * 2;
          state.rate[i] = 0.6 + Math.random() * 0.8;
          state.jitter[i] = Math.random();
          if (previous.length) state.presence[i] = previous[Math.min(i, previous.length - 1)];
          i++;
        }
      }
      state.maxDistance = Math.hypot(width, height);
      schedule();
    };

    const wake = () => {
      if (!state.raf && state.alive && state.visible) state.raf = requestAnimationFrame(frame);
    };

    const setActiveState = (value: boolean, x?: number, y?: number) => {
      if (state.active === value) return;
      const s = settingsRef.current;
      state.active = value;
      state.changedAt = state.time;
      if (value) {
        const usePointer = s.origin === 'pointer' && x !== undefined && y !== undefined;
        state.originX = usePointer ? x : state.width / 2;
        state.originY = usePointer ? y : state.height / 2;
      }
      schedule();
      setActive(value);
      wake();
    };

    const draw = () => {
      const s = settingsRef.current;
      const { width, height, ratio } = state;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const maskKey = `${state.count}|${width}|${height}|${s.fade}`;
      if (state.maskKey !== maskKey) {
        state.maskKey = maskKey;
        state.mask = new Float32Array(state.count);
        const near = Math.min(width, height) * 0.05;
        const far = Math.min(width, height) * 0.42;
        for (let i = 0; i < state.count; i++) {
          const edge = Math.min(state.x[i], width - state.x[i], state.y[i], height - state.y[i]);
          const t = clamp((edge - near) / (far - near), 0, 1);
          state.mask[i] = 1 - s.fade * t * t * t * (t * (t * 6 - 15) + 10);
        }
      }

      let presenceSum = 0;
      const elapsed = state.time - state.changedAt;
      const appearStep = state.dt / APPEAR;
      const exitStep = state.dt / EXIT;
      for (let i = 0; i < state.count; i++) {
        const current = state.presence[i];
        const ready = elapsed >= state.delay[i] || reduce;
        const target = state.active ? (ready ? 1 : 0) : ready ? 0 : current;
        if (reduce) state.presence[i] = target;
        else if (target > current) state.presence[i] = Math.min(1, current + appearStep);
        else if (target < current) state.presence[i] = Math.max(0, current - exitStep);
        presenceSum += state.presence[i];
      }

      const spotRadius = Math.min(width, height) * 0.35 + 24;
      const spotStrength = s.spotlight * state.spotPower;
      const frequency = (s.speed / 35) * 1.2;

      for (let color = 0; color < s.colors.length; color++) {
        ctx.fillStyle = s.colors[color];
        for (let i = 0; i < state.count; i++) {
          if (state.tint[i] !== color) continue;
          const presence = state.presence[i];
          if (presence <= 0.01) continue;
          const x = state.x[i];
          const y = state.y[i];
          let size = state.size[i] * presence;
          let alpha = 0.55 * presence;
          if (!reduce && s.speed > 0) {
            const wave = Math.sin(state.phase[i] + state.time * frequency * state.rate[i]);
            alpha += 0.12 * wave;
          }
          if (spotStrength > 0.01) {
            const near = smoothstep(spotRadius, 0, Math.hypot(x - state.spotX, y - state.spotY));
            size *= 1 + spotStrength * near * 0.65;
          }
          alpha = clamp(alpha * state.mask[i] * s.opacity, 0, 1);
          if (alpha <= 0.01 || size <= 0.4) continue;
          ctx.globalAlpha = alpha;
          ctx.fillRect(Math.round(x - size * 0.5), Math.round(y - size * 0.5), Math.round(size), Math.round(size));
        }
      }
      ctx.globalAlpha = 1;
      return presenceSum;
    };

    function frame(now: number) {
      state.raf = 0;
      if (!state.alive) return;
      const dt = state.last ? Math.min(0.05, (now - state.last) / 1000) : 1 / 60;
      state.last = now;
      state.dt = dt;
      state.time += dt;
      build();

      const want = state.hovering && !reduce ? 1 : 0;
      state.spotPower += (want - state.spotPower) * (1 - Math.exp(-(want ? 6 : 3) * dt));
      state.spotX += (state.pointerX - state.spotX) * Math.min(1, dt * 10);
      state.spotY += (state.pointerY - state.spotY) * Math.min(1, dt * 10);

      const presence = draw();
      const settling = state.active || presence > 0 || state.spotPower > 0.01;
      if (settling && state.visible) state.raf = requestAnimationFrame(frame);
      else state.last = 0;
    }

    const local = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      return [event.clientX - rect.left, event.clientY - rect.top];
    };

    const onEnter = (event: PointerEvent) => {
      const [x, y] = local(event);
      state.hovering = event.pointerType !== 'touch';
      state.pointerX = x;
      state.pointerY = y;
      state.spotX = x;
      state.spotY = y;
      if (state.mode === 'hover') setActiveState(true, x, y);
      wake();
    };

    const onMove = (event: PointerEvent) => {
      const [x, y] = local(event);
      state.pointerX = x;
      state.pointerY = y;
      wake();
    };

    const onLeave = () => {
      state.hovering = false;
      if (state.mode === 'hover') setActiveState(false);
      wake();
    };

    const onFocus = (event: FocusEvent<HTMLDivElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (state.mode === 'hover') setActiveState(true);
    };

    const onBlur = (event: FocusEvent<HTMLDivElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (state.mode === 'hover' && !state.hovering) setActiveState(false);
    };

    const sync = () => {
      state.mode = settingsRef.current.trigger;
    };

    container.addEventListener('pointerenter', onEnter);
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerleave', onLeave);

    const resizeObserver = new ResizeObserver(() => {
      build();
      wake();
    });
    resizeObserver.observe(container);

    const visibility = new IntersectionObserver((entries) => {
      state.visible = entries.some((entry) => entry.isIntersecting);
      if (state.visible) wake();
    });
    visibility.observe(container);

    engineRef.current = { onFocus, onBlur, wake, sync };
    sync();
    build();

    return () => {
      state.alive = false;
      cancelAnimationFrame(state.raf);
      resizeObserver.disconnect();
      visibility.disconnect();
      container.removeEventListener('pointerenter', onEnter);
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerleave', onLeave);
      engineRef.current = null;
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`${CARD} ${className}`.trim()}
      data-active={active || undefined}
      style={style}
      onFocus={noFocus ? undefined : (event) => engineRef.current?.onFocus(event)}
      onBlur={noFocus ? undefined : (event) => engineRef.current?.onBlur(event)}
      tabIndex={noFocus ? undefined : 0}
    >
      <canvas
        className="pointer-events-none absolute inset-0 z-0 block h-full w-full"
        ref={canvasRef}
        aria-hidden="true"
      />
      {children}
    </div>
  );
}
