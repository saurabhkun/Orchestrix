import { useState, useEffect, useRef } from 'react';
import { Search, Bell, ChevronDown, Calendar as CalendarIcon, Sparkles, LogOut, LogIn } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';

interface TopbarProps {
  onSearch?: (query: string) => void;
}

const WORKSPACE_PAGES = [
  { label: 'Dashboard', to: '/dashboard', keywords: 'overview home summary' },
  { label: 'My Events', to: '/events', keywords: 'events list create' },
  { label: 'Tasks', to: '/tasks', keywords: 'checklist dependencies milestones' },
  { label: 'Timeline', to: '/timeline', keywords: 'schedule dates gantt' },
  { label: 'Budget', to: '/budget', keywords: 'expenses money cost categories' },
  { label: 'Vendors', to: '/vendors', keywords: 'suppliers catering venue' },
  { label: 'AI Workspace (Three Agents)', to: '/ai-workspace?tab=agents', keywords: 'agents mastermind workhorse devil advocate replan risks' },
  { label: 'Settings', to: '/settings', keywords: 'diagnostics config status' },
];

export default function Topbar({ onSearch }: TopbarProps) {
  const { events, activeEventId, setActiveEventId, activeEvent } = useApp();
  const { user, isAuthenticated, logout, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const [showEventDropdown, setShowEventDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [searchVal, setSearchVal] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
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
    ? events.filter((ev) => ev.name.toLowerCase().includes(q) || ev.location.toLowerCase().includes(q))
    : [];
  const matchedPages = q
    ? WORKSPACE_PAGES.filter((p) => p.label.toLowerCase().includes(q) || p.keywords.includes(q))
    : [];

  return (
    <header className="h-16 bg-[#FAF9F5] border-b border-[#E2E6DC] flex items-center justify-between px-4 sm:px-8 shrink-0 z-20 gap-3">
      {/* Search Input */}
      <div ref={searchRef} className="relative w-48 sm:w-72">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          placeholder="Search events or pages..."
          value={searchVal}
          onFocus={() => {
            if (searchVal.trim()) setShowSearchDropdown(true);
          }}
          onChange={handleSearchChange}
          className="w-full pl-9 pr-4 py-2 bg-white border border-[#E2E6DC] rounded-xl text-[13px] text-[#17252B] placeholder-gray-400 focus:bg-white focus:border-[#52B9A3] focus:outline-none transition-all"
        />
        {showSearchDropdown && q && (
          <div className="absolute left-0 top-12 w-72 bg-white border border-[#E2E6DC] rounded-2xl shadow-xl py-2 z-50 max-h-72 overflow-y-auto">
            {matchedEvents.length === 0 && matchedPages.length === 0 ? (
              <div className="px-4 py-3 text-xs text-[#66717A]">No matches found.</div>
            ) : (
              <>
                {matchedEvents.length > 0 && (
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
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
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#E5EFE8] text-[#17252B] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate">{ev.name}</span>
                    <span className="text-[10px] text-[#66717A]">{ev.event_date}</span>
                  </button>
                ))}
                {matchedPages.length > 0 && (
                  <div className="px-3 py-1 mt-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Workspace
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
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#E5EFE8] text-[#164B3D] font-semibold cursor-pointer"
                  >
                    {page.label}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Event Selector Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowEventDropdown(!showEventDropdown)}
            className="flex items-center gap-2 px-3 sm:px-3.5 py-2 bg-white hover:bg-gray-50 rounded-xl text-[13px] font-semibold text-[#17252B] border border-[#E2E6DC] transition-colors cursor-pointer"
          >
            <CalendarIcon size={14} className="text-[#164B3D]" />
            <span className="max-w-28 sm:max-w-44 truncate">
              {activeEvent?.name || (events.length > 0 ? 'Select Event' : 'No Events')}
            </span>
            <ChevronDown size={14} className="text-gray-400" />
          </button>

          {showEventDropdown && (
            <div className="absolute right-0 top-12 w-64 bg-white border border-gray-100 rounded-2xl shadow-xl py-2 z-50">
              <div className="px-3 py-1.5 text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                Select Active Event
              </div>
              {events.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => {
                    setActiveEventId(e.id);
                    setShowEventDropdown(false);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 text-[13px] flex items-center justify-between hover:bg-gray-50 transition-colors cursor-pointer ${
                    e.id === activeEventId
                      ? 'bg-[#E5EFE8] text-[#164B3D] font-semibold'
                      : 'text-[#66717A]'
                  }`}
                >
                  <div className="truncate">
                    <p className="truncate">{e.name}</p>
                    <p className="text-[11px] text-gray-400 font-normal">{e.event_date} • {e.event_type}</p>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold uppercase ml-2 ${
                    e.feasibility_status === 'feasible' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                  }`}>
                    {e.feasibility_status}
                  </span>
                </button>
              ))}
              <div className="border-t border-gray-100 mt-1 pt-1 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowEventDropdown(false);
                    navigate('/events?create=true');
                  }}
                  className="w-full text-center py-2 text-[12px] font-semibold text-[#164B3D] hover:bg-[#E5EFE8] rounded-lg transition-colors cursor-pointer"
                >
                  + Create New Event
                </button>
              </div>
            </div>
          )}
        </div>

        {/* AI Workspace shortcut button */}
        <button
          type="button"
          onClick={() => navigate('/ai-workspace')}
          className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-[#E5EFE8] text-[#164B3D] border border-[#CCE4DA] rounded-xl text-[12px] font-semibold hover:bg-[#D8E9E1] transition-colors cursor-pointer"
        >
          <Sparkles size={14} className="text-[#52B9A3]" />
          <span>AI Replan</span>
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={handleToggleNotifications}
            className="w-9 h-9 rounded-xl border border-[#E2E6DC] bg-white flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-50 transition-colors relative cursor-pointer"
            aria-label="Notifications"
          >
            <Bell size={16} />
            <span className="w-2 h-2 rounded-full bg-[#52B9A3] absolute top-2 right-2 ring-2 ring-white" />
          </button>
          {showNotifications && (
            <div className="absolute right-0 top-11 w-72 bg-white border border-[#E2E6DC] rounded-2xl shadow-xl p-3.5 z-50">
              <div className="text-xs font-bold text-[#17252B] pb-2 border-b border-[#E2E6DC]">
                Event Activity
              </div>
              {notificationsLoading ? (
                <p className="text-xs text-[#66717A] py-4 text-center">Loading...</p>
              ) : notifications.length === 0 ? (
                <p className="text-xs text-[#66717A] py-4 text-center">
                  {activeEventId ? 'No activity recorded yet.' : 'Select an event to view activity.'}
                </p>
              ) : (
                <ul className="mt-2 max-h-60 overflow-y-auto space-y-1.5">
                  {notifications.slice(0, 8).map((act) => (
                    <li key={act.id} className="text-xs rounded-xl px-2.5 py-2 hover:bg-[#FAF9F5]">
                      <p className="font-semibold text-[#17252B]">{act.action}</p>
                      {act.details && <p className="text-[11px] text-[#66717A] mt-0.5">{act.details}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* User profile / Auth controls */}
        {isAuthenticated && user ? (
          <div className="flex items-center gap-2 pl-2">
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-emerald-600 to-[#164B3D] text-white flex items-center justify-center text-[13px] font-bold shadow-xs">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <span className="text-[13px] font-bold text-[#17252B] block truncate max-w-28">{user.name}</span>
              <span className="text-[11px] text-gray-400 block font-medium truncate max-w-28">{user.email}</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              title="Sign Out"
              className="w-9 h-9 ml-1 rounded-xl border border-gray-200 flex items-center justify-center text-gray-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#164B3D] text-white rounded-xl text-xs font-bold hover:bg-[#103D32] transition-colors shadow-xs cursor-pointer"
          >
            <LogIn size={14} />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
