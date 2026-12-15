import { useState, useEffect, useRef } from 'react';
import {
  Search,
  Bell,
  ChevronDown,
  Calendar as CalendarIcon,
  LogOut,
  LogIn,
  Menu,
  Plus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/8bit/button';
import api from '../api/client';

interface TopbarProps {
  onSearch?: (query: string) => void;
  onOpenMobileNav?: () => void;
}

const WORKSPACE_PAGES = [
  { label: 'Dashboard', to: '/dashboard', keywords: 'overview home summary' },
  { label: 'My Events', to: '/events', keywords: 'events list create' },
  { label: 'Event Planner', to: '/planner', keywords: 'create new event draft ai manual' },
  { label: 'Tasks', to: '/tasks', keywords: 'checklist dependencies milestones' },
  { label: 'Timeline', to: '/timeline', keywords: 'schedule dates graph' },
  { label: 'Budget', to: '/budget', keywords: 'expenses money cost categories' },
  { label: 'Vendors', to: '/vendors', keywords: 'suppliers catering venue' },
  {
    label: 'AI Workspace',
    to: '/workspace?tab=agents',
    keywords: 'agents mastermind workhorse devil advocate replan risks',
  },
  { label: 'Event Settings', to: '/settings', keywords: 'event settings parameters status preferences notes' },
];

export default function Topbar({ onSearch, onOpenMobileNav }: TopbarProps) {
  const { events, activeEventId, setActiveEventId, activeEvent } = useApp();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const [showEventDropdown, setShowEventDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [searchVal, setSearchVal] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const eventMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (eventMenuRef.current && !eventMenuRef.current.contains(e.target as Node)) {
        setShowEventDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleToggleNotifications = async () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (!next || !activeEventId) {
      setNotifications([]);
      return;
    }
    try {
      setNotificationsLoading(true);
      const data = await api.getActivities(activeEventId);
      setNotifications(data);
    } catch {
      setNotifications([]);
    } finally {
      setNotificationsLoading(false);
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchVal(val);
    setShowSearchDropdown(val.trim().length > 0);
    onSearch?.(val);
  };

  const q = searchVal.trim().toLowerCase();
  const matchedEvents = q
    ? events.filter(
        (ev) => ev.name.toLowerCase().includes(q) || ev.location.toLowerCase().includes(q)
      )
    : [];
  const matchedPages = q
    ? WORKSPACE_PAGES.filter((p) => p.label.toLowerCase().includes(q) || p.keywords.includes(q))
    : [];

  return (
    <header className="h-16 bg-[#FBF5E9] border-b-2 border-[#1F1A17] flex items-center justify-between px-4 sm:px-6 shrink-0 z-30 gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="lg:hidden w-9 h-9 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#FF6B35] flex items-center justify-center text-[#1F1A17] shrink-0 cursor-pointer"
            aria-label="Open navigation menu"
          >
            <Menu size={18} />
          </button>
        )}

        {/* Search Input */}
        <div ref={searchRef} className="relative w-36 sm:w-64 md:w-72">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4D433C]"
            aria-hidden="true"
          />
          <input
            type="search"
            placeholder="Search events or pages..."
            aria-label="Search events or pages"
            value={searchVal}
            onFocus={() => {
              if (searchVal.trim()) setShowSearchDropdown(true);
            }}
            onChange={handleSearchChange}
            className="w-full pl-8 pr-3 py-1.5 bg-[#F3E9D7] border-2 border-[#1F1A17] text-xs font-retro-body font-medium text-[#1F1A17] placeholder:text-[#786B61] focus:bg-[#FBF5E9] focus:outline-none"
          />

          {showSearchDropdown && q && (
            <div className="absolute left-0 top-11 w-72 max-w-[calc(100vw-2rem)] bg-[#FBF5E9] border-2 border-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] py-1.5 z-50 max-h-72 overflow-y-auto">
              {matchedEvents.length === 0 && matchedPages.length === 0 ? (
                <div className="px-3.5 py-2.5 text-xs text-[#4D433C]">No matches found.</div>
              ) : (
                <>
                  {matchedEvents.length > 0 && (
                    <div className="px-3 py-1 font-retro-mono text-[10px] font-bold uppercase text-[#4D433C]">
                      Events
                    </div>
                  )}
                  {matchedEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setActiveEventId(ev.id);
                        setShowSearchDropdown(false);
                        setSearchVal('');
                        navigate('/dashboard');
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#FF6B35] text-[#1F1A17] font-semibold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="truncate">{ev.name}</span>
                      <span className="font-retro-mono text-[10px] shrink-0">{ev.event_date}</span>
                    </button>
                  ))}
                  {matchedPages.length > 0 && (
                    <div className="px-3 py-1 mt-1 font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] border-t border-[#1F1A17]/20">
                      Pages
                    </div>
                  )}
                  {matchedPages.map((page) => (
                    <button
                      key={page.to}
                      type="button"
                      onClick={() => {
                        setShowSearchDropdown(false);
                        setSearchVal('');
                        navigate(page.to);
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#B8A1FF] text-[#1F1A17] font-semibold cursor-pointer"
                    >
                      {page.label}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Active Event Selector */}
        <div ref={eventMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setShowEventDropdown(!showEventDropdown)}
            className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 bg-[#F3E9D7] hover:bg-[#EADEC9] border-2 border-[#1F1A17] text-xs font-retro-body font-bold text-[#1F1A17] cursor-pointer"
          >
            <CalendarIcon size={13} className="shrink-0" aria-hidden="true" />
            <span className="max-w-20 sm:max-w-44 truncate">
              {activeEvent?.name || (events.length > 0 ? 'Select Event' : 'No Events')}
            </span>
            <ChevronDown size={13} className="shrink-0" aria-hidden="true" />
          </button>

          {showEventDropdown && (
            <div className="absolute right-0 top-11 w-64 max-w-[calc(100vw-2rem)] bg-[#FBF5E9] border-2 border-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] py-1.5 z-50">
              <div className="px-3 py-1.5 font-retro-mono text-[10px] font-bold text-[#4D433C] uppercase border-b border-[#1F1A17]/20">
                Active Event
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-[#1F1A17]/15">
                {events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setActiveEventId(ev.id);
                      setShowEventDropdown(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                      ev.id === activeEventId
                        ? 'bg-[#B8A1FF] text-[#1F1A17] font-bold'
                        : 'text-[#1F1A17] hover:bg-[#F3E9D7]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{ev.name}</p>
                      <p className="font-retro-mono text-[10px] text-[#4D433C]">
                        {ev.event_date} · {ev.event_type}
                      </p>
                    </div>
                    <span
                      className={`font-retro-mono text-[10px] px-1.5 py-0.5 border border-[#1F1A17] font-bold uppercase shrink-0 ${
                        ev.feasibility_status === 'feasible'
                          ? 'bg-[#A8D5A2] text-[#1F1A17]'
                          : 'bg-[#D93A2B] text-[#FBF5E9]'
                      }`}
                    >
                      {ev.feasibility_status}
                    </span>
                  </button>
                ))}
              </div>
              <div className="border-t-2 border-[#1F1A17] mt-1 pt-1.5 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowEventDropdown(false);
                    navigate('/planner');
                  }}
                  className="w-full text-center py-1.5 bg-[#FF6B35] border-2 border-[#1F1A17] text-xs font-bold text-[#1F1A17] hover:bg-[#F3E9D7] cursor-pointer"
                >
                  + Create Event
                </button>
              </div>
            </div>
          )}
        </div>

        {/* New Event Shortcut */}
        <Button
          type="button"
          size="sm"
          variant="default"
          onClick={() => navigate('/planner')}
          className="hidden md:inline-flex"
        >
          <Plus size={14} aria-hidden="true" />
          <span>New Event</span>
        </Button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={handleToggleNotifications}
            className="w-9 h-9 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#B8A1FF] flex items-center justify-center text-[#1F1A17] relative cursor-pointer"
            aria-label="Event activity notifications"
          >
            <Bell size={15} />
            {activeEventId && (
              <span className="w-2 h-2 bg-[#FF6B35] border border-[#1F1A17] absolute top-1.5 right-1.5" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-11 w-72 max-w-[calc(100vw-2rem)] bg-[#FBF5E9] border-2 border-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] p-3.5 z-50">
              <div className="font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17] pb-2 border-b-2 border-[#1F1A17]">
                Event Activity
              </div>
              {notificationsLoading ? (
                <p className="font-retro-mono text-xs text-[#4D433C] py-4 text-center">
                  Loading...
                </p>
              ) : notifications.length === 0 ? (
                <p className="text-xs text-[#4D433C] py-4 text-center">
                  {activeEventId ? 'No activity recorded yet.' : 'Select an event to view activity.'}
                </p>
              ) : (
                <ul className="mt-2 max-h-60 overflow-y-auto divide-y divide-[#1F1A17]/15">
                  {notifications.slice(0, 8).map((act) => (
                    <li key={act.id} className="text-xs py-2">
                      <p className="font-bold text-[#1F1A17]">{act.action}</p>
                      {act.details && (
                        <p className="text-[11px] text-[#4D433C] mt-0.5">{act.details}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* User / Auth Actions */}
        {isAuthenticated && user ? (
          <div className="flex items-center gap-2 pl-1">
            <div
              className="w-9 h-9 border-2 border-[#1F1A17] bg-[#B8A1FF] text-[#1F1A17] flex items-center justify-center font-retro-mono text-xs font-bold shrink-0"
              title={user.name}
            >
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden xl:block text-left leading-tight">
              <span className="text-xs font-bold text-[#1F1A17] block truncate max-w-28">
                {user.name}
              </span>
              <span className="font-retro-mono text-[10px] text-[#4D433C] block truncate max-w-28">
                {user.email}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-9 h-9 border-2 border-[#1F1A17] bg-[#FBF5E9] hover:bg-[#D93A2B] hover:text-[#FBF5E9] flex items-center justify-center text-[#1F1A17] cursor-pointer shrink-0 transition-colors"
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => navigate('/login')}>
            <LogIn size={14} aria-hidden="true" />
            <span>Sign In</span>
          </Button>
        )}
      </div>
    </header>
  );
}
