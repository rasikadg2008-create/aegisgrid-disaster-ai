import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowLeft,
  ClipboardList,
  Crosshair,
  FileSpreadsheet,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  PackageCheck,
  Plus,
  Settings2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { getOperationalRegion } from '../../config/regions.ts';
import type { AppPageId, Incident } from '../../types/disaster.ts';

interface AppShellProps {
  activePage: AppPageId;
  onNavigate: (page: AppPageId) => void;
  operatingMode: 'demo' | 'live';
  onModeChange: (mode: 'demo' | 'live') => void;
  activeRegionId: string;
  geminiConfigured: boolean;
  geminiModel: string;
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppPageId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'command-center', label: 'Disaster Operations Dashboard', icon: LayoutDashboard },
  { id: 'analysis', label: 'Image & Video Assessment', icon: Activity },
  { id: 'map', label: 'Incident Map', icon: MapIcon },
  { id: 'agents', label: 'Assessment Workflow', icon: ClipboardList },
  { id: 'resources', label: 'Resource Recommendations', icon: PackageCheck },
  { id: 'georef', label: 'Georeferencing', icon: Crosshair },
  { id: 'reports', label: 'Assessment Reports', icon: FileSpreadsheet },
  { id: 'integrations', label: 'System & Data Sources', icon: Settings2 },
];

export function AppShell({
  activePage,
  onNavigate,
  operatingMode,
  onModeChange,
  activeRegionId,
  geminiConfigured,
  geminiModel,
  incidents,
  selectedIncidentId,
  onSelectIncident,
  children,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const region = getOperationalRegion(activeRegionId);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const selectedIncident = incidents.find(
    (i) => i.incidentId === selectedIncidentId
  );

  const pageTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label ??
    'Disaster Operations Dashboard';

  useEffect(() => {
    if (mobileNavOpen) {
      wasOpenRef.current = true;
      window.requestAnimationFrame(() => closeBtnRef.current?.focus());
      const handleKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setMobileNavOpen(false);
        }
      };
      window.addEventListener('keydown', handleKey);
      return () => window.removeEventListener('keydown', handleKey);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      menuBtnRef.current?.focus();
    }
  }, [mobileNavOpen]);

  const handleNavClick = (id: AppPageId) => {
    onNavigate(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Skip to main content for keyboard & screen-reader users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-[#0F2744] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Restrained Navy Operational Sidebar */}
      <aside
        id="primary-sidebar"
        aria-label="Primary workspace navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 shrink-0 border-r border-[#0A1B30] bg-[#0F2744] text-slate-100 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/15 px-5">
          <button
            type="button"
            onClick={() => handleNavClick('command-center')}
            className="flex items-center gap-2.5 text-left text-white focus-visible:outline-2 focus-visible:outline-white"
          >
            <ShieldAlert className="h-5 w-5 text-blue-200 shrink-0" aria-hidden="true" />
            <div>
              <span className="block text-base font-bold tracking-tight leading-none">
                AegisGrid
              </span>
              <span className="block text-[11px] font-medium text-blue-200 mt-1">
                {region.shortName} Operations
              </span>
            </div>
          </button>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md text-blue-100 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[42px] flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors text-left focus-visible:outline-2 focus-visible:outline-white ${
                  isActive
                    ? 'bg-white text-[#0F2744] font-semibold shadow-xs'
                    : 'text-slate-100 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[#0F2744]' : 'text-blue-200'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/15 p-4 space-y-3 text-xs bg-[#0B1E36]">
          <div>
            <label
              htmlFor="active-incident-select"
              className="block font-medium text-blue-100 mb-1.5"
            >
              Active Incident Record
            </label>
            <select
              id="active-incident-select"
              value={selectedIncidentId}
              onChange={(e) => onSelectIncident(e.target.value)}
              className="w-full min-h-[38px] rounded-md border border-slate-500 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
            >
              {incidents.map((inc) => (
                <option key={inc.incidentId} value={inc.incidentId}>
                  {inc.incidentName}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-blue-100 leading-relaxed">
            Decision-support tool only. Field dispatch requires authorized officer approval.
          </p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Light Top Header Bar */}
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={menuBtnRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              aria-controls="primary-sidebar"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            {activePage !== 'command-center' && (
              <button
                type="button"
                onClick={() => onNavigate('command-center')}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Dashboard</span>
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="font-semibold text-slate-900 truncate">
                {pageTitle}
              </span>
              {selectedIncident && (
                <>
                  <span className="hidden md:inline text-slate-400" aria-hidden="true">
                    /
                  </span>
                  <span className="hidden md:inline text-slate-600 truncate max-w-[260px]">
                    {selectedIncident.incidentName}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('analysis')}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-md bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173963] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Assessment</span>
          </button>
        </header>

        {/* Compact Operational Mode & Technical Status Bar */}
        <div className="border-b border-slate-200 bg-slate-100 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white p-0.5"
            role="group"
            aria-label="Assessment execution mode"
          >
            <button
              type="button"
              onClick={() => onModeChange('live')}
              aria-pressed={operatingMode === 'live'}
              className={`min-h-[32px] px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                operatingMode === 'live'
                  ? 'bg-[#0F2744] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Gemini Assessment Mode
            </button>
            <button
              type="button"
              onClick={() => onModeChange('demo')}
              aria-pressed={operatingMode === 'demo'}
              className={`min-h-[32px] px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                operatingMode === 'demo'
                  ? 'bg-amber-100 text-amber-950 border border-amber-400'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Demo Mode (Sample Fallback)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-700">
            <span className="font-medium text-slate-800">
              Region: {region.name}
            </span>
            <span className="text-slate-400" aria-hidden="true">
              |
            </span>
            {operatingMode === 'demo' ? (
              <span className="font-semibold text-amber-900">
                Sample data fallback active — switch to Gemini Assessment Mode for live image review
              </span>
            ) : (
              <span
                className={`font-medium ${
                  geminiConfigured ? 'text-emerald-800' : 'text-amber-900'
                }`}
              >
                {geminiConfigured
                  ? `Gemini API Connection: Ready (${geminiModel})`
                  : 'Gemini API Connection: Server key not configured'}
              </span>
            )}
          </div>
        </div>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto focus:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
