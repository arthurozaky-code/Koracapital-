import React from 'react';
import {
  ArrowLeftRight,
  Award,
  Bot,
  Briefcase,
  Building2,
  CandlestickChart,
  FileSignature,
  FileText,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Settings,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { formatFCFA } from '../../constants/koraData';
import { DashboardTab } from '../../types/kora';
import { PWAInstallButton } from '../PWAInstallButton';

export interface SidebarNavItem {
  id: DashboardTab;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}

export const DASHBOARD_NAV_ITEMS: SidebarNavItem[] = [
  { id: 'overview', label: 'Tableau de bord', shortLabel: 'Accueil', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: 'portfolio', label: 'Mon portefeuille', shortLabel: 'Portefeuille', icon: <Wallet className="w-4 h-4 shrink-0" /> },
  { id: 'investments', label: 'Investissements', shortLabel: 'Investir', icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
  { id: 'wallet', label: 'Dépôts et retraits', shortLabel: 'Caisse', icon: <ArrowLeftRight className="w-4 h-4 shrink-0" /> },
  { id: 'market', label: 'Marché en direct', shortLabel: 'Marché', icon: <CandlestickChart className="w-4 h-4 shrink-0" /> },
  { id: 'community', label: 'Communauté', shortLabel: 'Communauté', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'referrals', label: 'Parrainage', shortLabel: 'Réseau', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'ambassador', label: 'Espace Responsable', shortLabel: 'Staff', icon: <Award className="w-4 h-4 shrink-0" /> },
  { id: 'employee_contract', label: 'Carrière & Contrat', shortLabel: 'Contrat', icon: <FileSignature className="w-4 h-4 shrink-0" /> },
  { id: 'history', label: 'Historique des opérations', shortLabel: 'Historique', icon: <History className="w-4 h-4 shrink-0" /> },
  { id: 'documents', label: 'Documents financiers', shortLabel: 'Documents', icon: <FileText className="w-4 h-4 shrink-0" /> },
  { id: 'assistant', label: 'Assistante IA', shortLabel: 'IA', icon: <Bot className="w-4 h-4 shrink-0" /> },
  { id: 'mobile_app', label: 'Application & APK', shortLabel: 'App', icon: <Smartphone className="w-4 h-4 shrink-0" /> },
  { id: 'support', label: 'Tickets d’assistance', shortLabel: 'Tickets', icon: <MessageSquare className="w-4 h-4 shrink-0" /> },
  { id: 'settings', label: 'Paramètres', shortLabel: 'Paramètres', icon: <Settings className="w-4 h-4 shrink-0" /> },
];

export const EMPLOYEE_NAV_ITEMS: SidebarNavItem[] = [
  { id: 'employee_workspace', label: 'Poste Employé', shortLabel: 'Poste', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
  { id: 'employee_branch', label: 'Branche Officielle', shortLabel: 'Branche', icon: <Building2 className="w-4 h-4 shrink-0" /> },
  { id: 'employee_contract', label: 'Contrat & Paie', shortLabel: 'Contrat', icon: <FileSignature className="w-4 h-4 shrink-0" /> },
  { id: 'overview', label: 'Vue Investisseur', shortLabel: 'Accueil', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: 'investments', label: 'Mes Investissements', shortLabel: 'Investir', icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
  { id: 'portfolio', label: 'Portefeuilles', shortLabel: 'Portefeuille', icon: <Wallet className="w-4 h-4 shrink-0" /> },
  { id: 'wallet', label: 'Dépôts et retraits', shortLabel: 'Caisse', icon: <ArrowLeftRight className="w-4 h-4 shrink-0" /> },
  { id: 'market', label: 'Marché en direct', shortLabel: 'Marché', icon: <CandlestickChart className="w-4 h-4 shrink-0" /> },
  { id: 'community', label: 'Communauté', shortLabel: 'Communauté', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'referrals', label: 'Parrainage', shortLabel: 'Réseau', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'history', label: 'Historique', shortLabel: 'Historique', icon: <History className="w-4 h-4 shrink-0" /> },
  { id: 'documents', label: 'Documents', shortLabel: 'Documents', icon: <FileText className="w-4 h-4 shrink-0" /> },
  { id: 'assistant', label: 'Assistante IA', shortLabel: 'IA', icon: <Bot className="w-4 h-4 shrink-0" /> },
  { id: 'mobile_app', label: 'Application & APK', shortLabel: 'App', icon: <Smartphone className="w-4 h-4 shrink-0" /> },
  { id: 'support', label: 'Tickets d’assistance', shortLabel: 'Tickets', icon: <MessageSquare className="w-4 h-4 shrink-0" /> },
  { id: 'settings', label: 'Paramètres', shortLabel: 'Paramètres', icon: <Settings className="w-4 h-4 shrink-0" /> },
];

interface DashboardSidebarProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  mobileNavOpen: boolean;
  onCloseMobileNav: () => void;
  isLedgerConsistent: boolean;
  confirmedBalance: number;
  hideBalance: boolean;
  isAdmin?: boolean;
  isActiveEmployee?: boolean;
  employeeTitle?: string;
  employeeContractNumber?: string;
  onOpenAdmin?: () => void;
  onBackToLanding: () => void;
  onSignOut: () => Promise<void>;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  activeTab,
  onSelectTab,
  mobileNavOpen,
  onCloseMobileNav,
  isLedgerConsistent,
  confirmedBalance,
  hideBalance,
  isAdmin = false,
  isActiveEmployee = false,
  employeeTitle,
  employeeContractNumber,
  onOpenAdmin,
  onBackToLanding,
  onSignOut,
}) => {
  const navItems = isActiveEmployee ? EMPLOYEE_NAV_ITEMS : DASHBOARD_NAV_ITEMS;

  const brandBlock = (
    <div className={`px-5 py-5 border-b border-white/10 text-center ${isActiveEmployee ? 'bg-[#050B18]' : ''}`}>
      <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-gradient-to-br from-[#E6B949]/20 to-[#C59B27]/5 border border-[#E6B949]/35 mb-2.5 overflow-hidden">
        <img src="/pwa-192x192.png" alt="KoraCapital" className="w-full h-full object-cover" />
      </div>
      <div className="text-xl font-extrabold tracking-tight text-white font-display">
        Kora<span className="text-[#E6B949]">Capital</span>
      </div>
      {isActiveEmployee ? (
        <div className="mt-1.5 space-y-0.5">
          <p className="text-[11px] font-semibold text-[#E6B949] truncate">
            {employeeTitle || 'Employé Phase 1'}
          </p>
          <p className="text-[10px] font-mono text-slate-400">
            {employeeContractNumber || 'COLLABORATEUR'}
          </p>
        </div>
      ) : (
        <p className="text-[11px] text-slate-400 italic mt-1 leading-snug">
          Investir aujourd’hui, bâtir demain
        </p>
      )}
    </div>
  );

  const navList = (isMobileDrawer: boolean) => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navigation principale">
      {navItems.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectTab(item.id);
              if (isMobileDrawer) onCloseMobileNav();
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] shadow-md shadow-amber-950/30'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <span className={active ? 'text-[#081124]' : 'text-slate-400'}>{item.icon}</span>
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  const footerBlock = (
    <div className="p-3.5 border-t border-white/10 space-y-2.5">
      <PWAInstallButton
        compact
        className="w-full"
        onOpenCenter={() => {
          onSelectTab('mobile_app');
          onCloseMobileNav();
        }}
      />

      {isAdmin && onOpenAdmin && (
        <button
          type="button"
          onClick={() => {
            onOpenAdmin();
            onCloseMobileNav();
          }}
          className="w-full py-2 px-3 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E6B949] text-xs font-bold hover:bg-[#D4AF37]/25 transition-colors cursor-pointer"
        >
          Ouvrir Console Admin
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onSelectTab('portfolio');
          onCloseMobileNav();
        }}
        className="w-full text-left rounded-xl bg-gradient-to-br from-[#231B0B] to-[#111728] border border-[#E6B949]/30 p-3 hover:border-[#E6B949]/55 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 text-[#E6B949] text-xs font-bold">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{isLedgerConsistent ? 'Portefeuille actif' : 'Synchronisation requise'}</span>
        </div>
        <p className="text-[11px] font-mono tabular-nums text-[#E6B949] mt-1">
          {hideBalance ? '•••••• FCFA' : formatFCFA(confirmedBalance)}
        </p>
      </button>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onBackToLanding}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" />
          <span>Accueil</span>
        </button>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs font-medium text-slate-200 hover:bg-red-500/15 hover:text-red-200 hover:border-red-400/30 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Déconnexion</span>
        </button>
      </div>
    </div>
  );

  // Compact mobile bottom bar: switches for active employees (no Security tab)
  const mobileBarItems: DashboardTab[] = isActiveEmployee
    ? ['employee_workspace', 'employee_branch', 'investments', 'wallet', 'assistant']
    : ['overview', 'market', 'wallet', 'community', 'assistant'];

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 text-slate-100 border-r border-white/10 sticky top-0 h-screen ${
          isActiveEmployee ? 'bg-[#050B18]' : 'bg-[#081226]'
        }`}
      >
        {brandBlock}
        {navList(false)}
        {footerBlock}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobileNav}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#081226] text-white h-full flex flex-col border-r border-white/10 z-10">
            <div className="px-4 py-3.5 flex items-center justify-between border-b border-white/10">
              <span className="text-base font-extrabold tracking-tight text-white font-display">
                Kora<span className="text-[#E6B949]">Capital</span>
              </span>
              <button
                type="button"
                onClick={onCloseMobileNav}
                aria-label="Fermer le menu"
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {navList(true)}
            {footerBlock}
          </aside>
        </div>
      )}

      <nav
        aria-label="Navigation mobile"
        className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-[#081226]/95 backdrop-blur-md border-t border-white/10 h-14 grid grid-cols-5"
      >
        {mobileBarItems.map((tabId) => {
          const item = DASHBOARD_NAV_ITEMS.find((n) => n.id === tabId)!;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[#E6B949]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[64px]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
