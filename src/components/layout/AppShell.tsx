import { useState, type ReactNode } from 'react';
import {
  Activity,
  Bot,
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
  { id: 'command-center', label: 'Command Center', icon: LayoutDashboard },
  { id: 'analysis', label: 'Analysis Workspace', icon: Activity },
  { id: 'map', label: 'Interactive Map', icon: MapIcon },
  { id: 'agents', label: 'AI Agent Pipeline', icon: Bot },
  { id: 'resources', label: 'Resource Planning', icon: PackageCheck },
  { id: 'georef', label: 'Georeferencing', icon: Crosshair },
  { id: 'reports', label: 'Reports & Export', icon: FileSpreadsheet },
  { id: 'integrations', label: 'Integrations', icon: Settings2 },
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

  const selectedIncident = incidents.find(
    (i) => i.incidentId === selectedIncidentId
  );

  const pageTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Command Center';

  const handleNavClick = (id: AppPageId) => {
    onNavigate(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/80 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        aria-label="Primary workspace navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 border-r border-slate-800 bg-slate-900 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <a
            href="#command-center"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('command-center');
            }}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <ShieldAlert className="h-5 w-5 text-sky-400 shrink-0" aria-hidden="true" />
            <span>AegisGrid</span>
          </a>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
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
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  isActive
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 space-y-3 text-xs">
          <div>
            <label
              htmlFor="active-incident-select"
              className="block font-medium text-slate-400 mb-1.5"
            >
              Active Incident Context
            </label>
            <select
              id="active-incident-select"
              value={selectedIncidentId}
              onChange={(e) => onSelectIncident(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {incidents.map((inc) => (
                <option key={inc.incidentId} value={inc.incidentId}>
                  {inc.incidentName}
                </option>
              ))}
            </select>
          </div>
          <div className="text-slate-400 leading-relaxed">
            Decision-support system only. Human approval required before field dispatch.
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950/95 px-4 sm:px-6 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 lg:hidden focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="font-semibold text-slate-100 truncate">
                {pageTitle}
              </span>
              {selectedIncident && (
                <>
                  <span className="hidden sm:inline text-slate-600" aria-hidden="true">
                    /
                  </span>
                  <span className="hidden sm:inline text-slate-400 truncate max-w-[260px]">
                    {selectedIncident.incidentName}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('analysis')}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Analysis</span>
          </button>
        </header>

        {/* Workspace Mode & Data Provenance Toolbar (below top bar) */}
        <div className="border-b border-slate-800 bg-slate-900/60 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 p-1 rounded-lg bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => onModeChange('live')}
              className={`px-3 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                operatingMode === 'live'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Live AI Mode (Gemini)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('demo')}
              className={`px-3 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                operatingMode === 'demo'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Demo Mode (Optional Fallback)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-sky-300 font-medium">
              Region: {region.name}
            </span>
            {operatingMode === 'demo' ? (
              <span className="font-medium text-amber-300">
                DEMO / SIMULATED DATA fallback active — switch to Live AI Mode for real Gemini analysis
              </span>
            ) : (
              <span className={geminiConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                {geminiConfigured
                  ? `Live Gemini connected (${geminiModel}) · Server-side execution`
                  : 'Gemini API key not configured on server — live analysis requires GEMINI_API_KEY'}
              </span>
            )}
          </div>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
