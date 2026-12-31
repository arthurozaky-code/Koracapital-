import React, { useState } from 'react';
import {
  Bell,
  Bot,
  ChevronDown,
  Crown,
  HelpCircle,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  RefreshCw,
  Settings,
  Wallet,
} from 'lucide-react';
import { DashboardNotification } from '../../types/enterprise';
import { DashboardTab, DisplayDensity, UserProfile } from '../../types/kora';
import { getWatDateParts, maskEmail } from '../../utils/cemacSchedule';

interface DashboardHeaderProps {
  profile: UserProfile;
  userPhotoUrl?: string | null;
  emailVerified?: boolean;
  density: DisplayDensity;
  onChangeDensity: (d: DisplayDensity) => void;
  notifications: DashboardNotification[];
  unreadCount: number;
  onMarkAllRead: () => void;
  onMarkOneRead: (id: string) => void;
  syncing: boolean;
  onSyncGains: () => Promise<void>;
  onOpenMobileNav: () => void;
  onSelectTab: (tab: DashboardTab) => void;
  isAdmin?: boolean;
  isActiveEmployee?: boolean;
  onOpenAdmin?: () => void;
  onBackToLanding: () => void;
  onSignOut: () => Promise<void>;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  profile,
  userPhotoUrl,
  emailVerified = true,
  density,
  onChangeDensity,
  notifications,
  unreadCount,
  onMarkAllRead,
  onMarkOneRead,
  syncing,
  onSyncGains,
  onOpenMobileNav,
  onSelectTab,
  isAdmin = false,
  isActiveEmployee = false,
  onOpenAdmin,
  onBackToLanding,
  onSignOut,
}) => {
  const canAccessEmployeeTools = isActiveEmployee;
  const watClock = `${getWatDateParts().timeFormatted} WAT`;
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const firstName = profile.displayName.trim().split(/\s+/)[0] || profile.displayName;
  const initials = profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  const is4K = density === 'uhd4k';

  return (
    <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#E2E8F0]">
      <div
        className={`mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between gap-4 ${
          is4K ? 'max-w-[2400px]' : 'max-w-[1440px]'
        }`}
      >
        {/* Left: Welcome Greeting + Mobile Menu Trigger */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Ouvrir le menu de navigation"
            className="lg:hidden p-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight truncate font-display">
              Bonjour {firstName}
            </h1>
            <p className="text-xs text-[#64748B] truncate font-mono tabular-nums">
              {isActiveEmployee ? 'Employé plein temps' : 'Stagiaire'} · {watClock}
            </p>
          </div>
        </div>

        {/* Right: Density Switch, Sync, Notifications Bell, Account Profile Menu */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden xl:flex items-center gap-1 p-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl">
            <button
              type="button"
              onClick={() => onChangeDensity('standard')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                density === 'standard'
                  ? 'bg-[#FFFFFF] text-[#0F172A] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => onChangeDensity('uhd4k')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                density === 'uhd4k'
                  ? 'bg-[#1E40AF] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>4K UHD</span>
            </button>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void onSyncGains()}
            title="Actualiser les cycles 24h et commissions"
            className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1E40AF] border border-[#BFDBFE] font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">
              {syncing ? 'Synchronisation...' : 'Synchroniser'}
            </span>
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((p) => !p);
                setAccountMenuOpen(false);
              }}
              aria-label="Centre de notifications"
              className="relative p-2.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl shadow-xl z-50 overflow-hidden animate-kora-enter">
                <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#0F172A]">Notifications importantes</p>
                    <p className="text-[11px] text-[#64748B]">
                      {unreadCount > 0
                        ? `${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`
                        : 'Toutes lues'}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="text-[11px] font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                    >
                      Tout marquer lu
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]">
                  {notifications.map((notif) => (
                    <button
                      key={notif.id}
                      type="button"
                      onClick={() => onMarkOneRead(notif.id)}
                      className={`w-full text-left px-4 py-3 transition-colors hover:bg-[#F8FAFC] cursor-pointer ${
                        notif.read ? 'bg-transparent' : 'bg-[#EFF6FF]/65'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-[#0F172A]">{notif.title}</p>
                        {notif.amountLabel && (
                          <span className="text-[11px] font-mono font-bold text-[#1E40AF] shrink-0 tabular-nums">
                            {notif.amountLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#475569] mt-0.5 line-clamp-2">{notif.message}</p>
                      <div className="flex items-center justify-between mt-1.5 text-[10px] text-[#64748B] font-mono">
                        <span>
                          {new Date(notif.timestampMs).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span>{notif.read ? 'Lu' : 'Nouveau'}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account Menu with Real Profile Photo */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen((p) => !p);
                setNotificationsOpen(false);
              }}
              className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              {userPhotoUrl && !avatarFailed ? (
                <img
                  src={userPhotoUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-8 h-8 rounded-full object-cover border border-[#1E40AF]/30 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#1E40AF] flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {initials || 'KC'}
                </div>
              )}
              <div className="hidden sm:block text-left min-w-0 max-w-[150px]">
                <p className="text-xs font-bold text-[#0F172A] truncate">{profile.displayName}</p>
                <p className="text-[10px] text-[#1E40AF] flex items-center gap-1 truncate font-medium">
                  <Crown className="w-3 h-3 shrink-0" />
                  <span>{isActiveEmployee ? 'Employé plein temps' : 'Stagiaire'}</span>
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl shadow-xl z-50 py-2 animate-kora-enter">
                <div className="px-4 py-2.5 border-b border-[#E2E8F0]">
                  <p className="text-xs font-bold text-[#0F172A] truncate">{profile.displayName}</p>
                  <p className="text-[11px] text-[#1E40AF] font-semibold">
                    {isActiveEmployee ? 'Employé plein temps' : 'Stagiaire'}
                    {emailVerified ? ' · Compte vérifié' : ''}
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate font-mono mt-0.5">
                    {maskEmail(profile.email)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab('portfolio');
                    setAccountMenuOpen(false);
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-[#334155] hover:bg-[#F8FAFC] flex items-center gap-2.5 cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5 text-[#1E40AF]" />
                  <span>Mon portefeuille</span>
                </button>
                {isAdmin && onOpenAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAdmin();
                      setAccountMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-semibold text-[#1E40AF] hover:bg-[#EFF6FF] flex items-center gap-2.5 cursor-pointer"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    <span>Console Administrateur</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab('assistant');
                    setAccountMenuOpen(false);
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-[#334155] hover:bg-[#F8FAFC] flex items-center gap-2.5 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5 text-[#1E40AF]" />
                  <span>Assistante IA</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab('settings');
                    setAccountMenuOpen(false);
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-[#334155] hover:bg-[#F8FAFC] flex items-center gap-2.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Profil &amp; Confidentialité</span>
                </button>
                {canAccessEmployeeTools && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('support');
                      setAccountMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-left text-xs text-[#334155] hover:bg-[#F8FAFC] flex items-center gap-2.5 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Tickets d’assistance</span>
                  </button>
                )}
                <div className="my-1 border-t border-[#E2E8F0]" />
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onBackToLanding();
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-[#475569] hover:bg-[#F8FAFC] flex items-center gap-2.5 cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>Retour à l’accueil</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    void onSignOut();
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Se déconnecter</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
