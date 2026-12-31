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
  Newspaper,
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
import { KoraLogo } from '../KoraLogo';
import { PWAInstallButton } from '../PWAInstallButton';

export interface SidebarNavItem {
  id: DashboardTab;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}

// Strictly ordinary user tabs (non-employees): employee/advanced modules remain hidden until contract is active.
export const DASHBOARD_NAV_ITEMS: SidebarNavItem[] = [
  { id: 'overview', label: 'Tableau de bord', shortLabel: 'Accueil', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: 'news', label: 'Actualités', shortLabel: 'Actualités', icon: <Newspaper className="w-4 h-4 shrink-0" /> },
  { id: 'portfolio', label: 'Mon portefeuille', shortLabel: 'Portefeuille', icon: <Wallet className="w-4 h-4 shrink-0" /> },
  { id: 'investments', label: 'Investissements', shortLabel: 'Investir', icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
  { id: 'wallet', label: 'Dépôts et retraits', shortLabel: 'Caisse', icon: <ArrowLeftRight className="w-4 h-4 shrink-0" /> },
  { id: 'market', label: 'Marchés 4K', shortLabel: 'Marchés', icon: <CandlestickChart className="w-4 h-4 shrink-0" /> },
  { id: 'trading', label: 'Trading IA', shortLabel: 'Trading', icon: <Bot className="w-4 h-4 shrink-0" /> },
  { id: 'history', label: 'Historique', shortLabel: 'Historique', icon: <History className="w-4 h-4 shrink-0" /> },
  { id: 'community', label: 'Communauté', shortLabel: 'Communauté', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'referrals', label: 'Parrainage', shortLabel: 'Réseau', icon: <Award className="w-4 h-4 shrink-0" /> },
  { id: 'assistant', label: 'Assistante IA', shortLabel: 'IA', icon: <Bot className="w-4 h-4 shrink-0" /> },
  { id: 'mobile_app', label: 'Application mobile', shortLabel: 'App', icon: <Smartphone className="w-4 h-4 shrink-0" /> },
  { id: 'settings', label: 'Profil & Confidentialité', shortLabel: 'Profil', icon: <Settings className="w-4 h-4 shrink-0" /> },
];

export const EMPLOYEE_NAV_ITEMS: SidebarNavItem[] = [
  { id: 'employee_workspace', label: 'Poste Employé', shortLabel: 'Poste', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
  { id: 'employee_branch', label: 'Branche Officielle', shortLabel: 'Branche', icon: <Building2 className="w-4 h-4 shrink-0" /> },
  { id: 'employee_contract', label: 'Contrat & Paie', shortLabel: 'Contrat', icon: <FileSignature className="w-4 h-4 shrink-0" /> },
  { id: 'ambassador', label: 'Espace Responsable', shortLabel: 'Staff', icon: <Award className="w-4 h-4 shrink-0" /> },
  { id: 'overview', label: 'Tableau de bord', shortLabel: 'Accueil', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: 'news', label: 'Actualités', shortLabel: 'Actualités', icon: <Newspaper className="w-4 h-4 shrink-0" /> },
  { id: 'investments', label: 'Mes Investissements', shortLabel: 'Investir', icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
  { id: 'portfolio', label: 'Portefeuilles', shortLabel: 'Portefeuille', icon: <Wallet className="w-4 h-4 shrink-0" /> },
  { id: 'wallet', label: 'Dépôts et retraits', shortLabel: 'Caisse', icon: <ArrowLeftRight className="w-4 h-4 shrink-0" /> },
  { id: 'market', label: 'Marchés 4K', shortLabel: 'Marchés', icon: <CandlestickChart className="w-4 h-4 shrink-0" /> },
  { id: 'trading', label: 'Trading IA', shortLabel: 'Trading', icon: <Bot className="w-4 h-4 shrink-0" /> },
  { id: 'history', label: 'Historique', shortLabel: 'Historique', icon: <History className="w-4 h-4 shrink-0" /> },
  { id: 'community', label: 'Communauté', shortLabel: 'Communauté', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'referrals', label: 'Parrainage', shortLabel: 'Réseau', icon: <Users className="w-4 h-4 shrink-0" /> },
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
  // Strictly separate Admin Console from Client Space: Admin sees ordinary Stagiaire menu unless active employee contract.
  const canAccessEmployeeTools = isActiveEmployee;
  const navItems = canAccessEmployeeTools ? EMPLOYEE_NAV_ITEMS : DASHBOARD_NAV_ITEMS;

  const brandBlock = (
    <div className={`px-5 py-5 border-b border-[#E2E8F0] ${isActiveEmployee ? 'bg-[#F8FAFC]' : 'bg-[#FFFFFF]'}`}>
      <KoraLogo
        size={48}
        wordmarkSize="lg"
        centered
        subtitle={
          isActiveEmployee
            ? `${employeeTitle || 'Employé plein temps'} · ${employeeContractNumber || 'ACTIF'}`
            : 'Stagiaire · Investir & bâtir'
        }
      />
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
                ? 'bg-[#1E40AF] text-white shadow-xs'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            <span className={active ? 'text-white' : 'text-[#64748B]'}>{item.icon}</span>
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  const footerBlock = (
    <div className="p-3.5 border-t border-[#E2E8F0] space-y-2.5 bg-[#FFFFFF]">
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
          className="w-full py-2 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-xs font-bold hover:bg-[#DBEAFE] transition-colors cursor-pointer"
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
        className="w-full text-left rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3 hover:border-[#1E40AF]/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 text-[#1E40AF] text-xs font-bold">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{isLedgerConsistent ? 'Portefeuille actif' : 'Synchronisation requise'}</span>
        </div>
        <p className="text-[11px] font-mono tabular-nums text-[#0F172A] font-semibold mt-1">
          {hideBalance ? '•••••• FCFA' : formatFCFA(confirmedBalance)}
        </p>
      </button>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onBackToLanding}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" />
          <span>Accueil</span>
        </button>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-xs font-medium text-[#334155] hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Déconnexion</span>
        </button>
      </div>
    </div>
  );

  // Compact mobile bottom bar: switches for active employees (no Security tab)
  const mobileBarItems: DashboardTab[] = canAccessEmployeeTools
    ? ['employee_workspace', 'trading', 'investments', 'wallet', 'assistant']
    : ['overview', 'news', 'trading', 'community', 'assistant'];

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 text-[#0F172A] border-r border-[#E2E8F0] sticky top-0 h-[100dvh] ${
          isActiveEmployee ? 'bg-[#F8FAFC]' : 'bg-[#FFFFFF]'
        }`}
      >
        {brandBlock}
        {navList(false)}
        {footerBlock}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs"
            onClick={onCloseMobileNav}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#FFFFFF] text-[#0F172A] h-full flex flex-col border-r border-[#E2E8F0] z-10 shadow-xl">
            <div className="px-4 py-3.5 flex items-center justify-between border-b border-[#E2E8F0]">
              <KoraLogo size={30} wordmarkSize="sm" />
              <button
                type="button"
                onClick={onCloseMobileNav}
                aria-label="Fermer le menu"
                className="p-2 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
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
        className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E2E8F0] h-14 grid grid-cols-5"
      >
        {mobileBarItems.map((tabId) => {
          const item =
            EMPLOYEE_NAV_ITEMS.find((n) => n.id === tabId) ||
            DASHBOARD_NAV_ITEMS.find((n) => n.id === tabId);
          if (!item) return null;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[#1E40AF] font-semibold' : 'text-[#64748B] hover:text-[#0F172A]'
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
