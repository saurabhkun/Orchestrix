import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Calendar,
  CalendarPlus,
  Wallet,
  Clock,
  CheckSquare,
  Users,
  Sparkles,
  Radio,
  Palette,
  Award,
  Settings,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PixelBrandMark } from './landing/PixelIcons';

interface SidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

export default function Sidebar({ mobileOpen = false, onClose }: SidebarProps) {
  const { activeEvent } = useApp();
  const navigate = useNavigate();

  const pendingTaskCount = activeEvent
    ? Math.max(0, activeEvent.task_count - activeEvent.completed_tasks)
    : 0;

  const navItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/events', icon: Calendar, label: 'My Events' },
    { to: '/planner', icon: CalendarPlus, label: 'Event Planner' },
    {
      to: '/tasks',
      icon: CheckSquare,
      label: 'Tasks',
      badge: pendingTaskCount > 0 ? String(pendingTaskCount) : undefined,
    },
    { to: '/timeline', icon: Clock, label: 'Timeline' },
    { to: '/budget', icon: Wallet, label: 'Budget' },
    { to: '/vendors', icon: Users, label: 'Vendors' },
    { to: '/event-day', icon: Radio, label: 'Event Day' },
    { to: '/creative', icon: Palette, label: 'Creative Studio' },
    { to: '/community', icon: Award, label: 'Showcase & Support' },
    { to: '/workspace', icon: Sparkles, label: 'AI Workspace' },
  ];

  const handleNavigate = (path: string) => {
    navigate(path);
    onClose?.();
  };

  const sidebarBody = (
    <div className="w-64 h-full bg-[#FBF5E9] border-r-2 border-[#1F1A17] flex flex-col select-none overflow-y-auto">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b-2 border-[#1F1A17] flex items-center justify-between gap-2 shrink-0 bg-[#F3E9D7]">
        <button
          type="button"
          onClick={() => handleNavigate('/')}
          className="flex items-center gap-2.5 cursor-pointer text-left min-w-0 py-1"
          title="Go to Home Page"
        >
          <PixelBrandMark />
          <span className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none truncate">
            Orchestrix
          </span>
        </button>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden w-8 h-8 border-2 border-[#1F1A17] bg-[#FBF5E9] hover:bg-[#FF6B35] flex items-center justify-center text-[#1F1A17] cursor-pointer shrink-0"
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 p-4 space-y-1.5" aria-label="Main navigation">
        {navItems.map(({ to, icon: Icon, label, badge }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => onClose?.()}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 text-sm font-retro-body font-semibold border-2 transition-colors ${
                isActive
                  ? 'bg-[#FF6B35] text-[#1F1A17] border-[#1F1A17] shadow-[2px_2px_0_0_#1F1A17]'
                  : 'border-transparent text-[#4D433C] hover:bg-[#F3E9D7] hover:text-[#1F1A17]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  size={16}
                  strokeWidth={isActive ? 2.4 : 2}
                  className="text-[#1F1A17] shrink-0"
                />
                <span className="flex-1 truncate">{label}</span>
                {badge && (
                  <span
                    className={`font-retro-mono text-[11px] px-1.5 py-0.5 border border-[#1F1A17] font-bold ${
                      isActive ? 'bg-[#FBF5E9] text-[#1F1A17]' : 'bg-[#EADEC9] text-[#1F1A17]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom Settings Link */}
      <div className="p-4 border-t-2 border-[#1F1A17] bg-[#F3E9D7]">
        <NavLink
          to="/settings"
          onClick={() => onClose?.()}
          className={({ isActive }) =>
            `w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-retro-body font-semibold border-2 transition-colors ${
              isActive
                ? 'bg-[#B8A1FF] text-[#1F1A17] border-[#1F1A17] shadow-[2px_2px_0_0_#1F1A17]'
                : 'border-transparent text-[#4D433C] hover:bg-[#EADEC9] hover:text-[#1F1A17]'
            }`
          }
        >
          <Settings size={16} className="text-[#1F1A17] shrink-0" />
          <span>Event Settings</span>
        </NavLink>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-full shrink-0" aria-label="Workspace sidebar">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1F1A17]/60"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full" aria-label="Mobile navigation">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
