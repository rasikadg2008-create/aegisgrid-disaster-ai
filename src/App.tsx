import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchSystemHealth } from './services/apiClient.ts';
import {
  INITIAL_DEMO_INCIDENTS,
  INITIAL_DEMO_RESOURCES,
} from './services/demoData.ts';
import type {
  AppPageId,
  Incident,
  IntegrationProviderStatus,
  ResourceItem,
} from './types/disaster.ts';
import { AppShell } from './components/layout/AppShell.tsx';
import { ConfirmModal } from './components/common/ConfirmModal.tsx';
import { CommandCenterPage } from './components/dashboard/CommandCenterPage.tsx';
import { AnalysisWorkspacePage } from './components/analysis/AnalysisWorkspacePage.tsx';
import { AgentWorkspacePage } from './components/agents/AgentWorkspacePage.tsx';
import { ResourcePlanningPage } from './components/resources/ResourcePlanningPage.tsx';
import { GeorefValidationPage } from './components/georef/GeorefValidationPage.tsx';
import { ReportExportPage } from './components/reports/ReportExportPage.tsx';
import { IntegrationsSettingsPage } from './components/settings/IntegrationsSettingsPage.tsx';

const DisasterMapPage = lazy(() =>
  import('./components/map/DisasterMapPage.tsx').then((m) => ({
    default: m.DisasterMapPage,
  }))
);

const INCIDENTS_STORAGE_KEY = 'aegisgrid_incidents_tn_v2';
const RESOURCES_STORAGE_KEY = 'aegisgrid_resources_v1';

function loadStoredIncidents(): Incident[] {
  try {
    const raw = localStorage.getItem(INCIDENTS_STORAGE_KEY);
    if (!raw) return INITIAL_DEMO_INCIDENTS;
    const parsed = JSON.parse(raw) as Incident[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : INITIAL_DEMO_INCIDENTS;
  } catch {
    return INITIAL_DEMO_INCIDENTS;
  }
}

function loadStoredResources(): ResourceItem[] {
  try {
    const raw = localStorage.getItem(RESOURCES_STORAGE_KEY);
    if (!raw) return INITIAL_DEMO_RESOURCES;
    const parsed = JSON.parse(raw) as ResourceItem[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : INITIAL_DEMO_RESOURCES;
  } catch {
    return INITIAL_DEMO_RESOURCES;
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPageId>('command-center');
  const [incidents, setIncidents] = useState<Incident[]>(loadStoredIncidents);
  const [resources, setResources] = useState<ResourceItem[]>(
    loadStoredResources
  );
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>(
    () => loadStoredIncidents()[0]?.incidentId ?? ''
  );

  const [operatingMode, setOperatingMode] = useState<'demo' | 'live'>('live');
  const [activeRegionId, setActiveRegionId] = useState<string>('tamil-nadu');
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiModel, setGeminiModel] = useState('gemini-4-hydrogen');
  const [providers, setProviders] = useState<IntegrationProviderStatus[]>([]);
  const [isRefreshingHealth, setIsRefreshingHealth] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const refreshHealth = useCallback(async () => {
    setIsRefreshingHealth(true);
    try {
      const health = await fetchSystemHealth();
      setGeminiConfigured(health.geminiConfigured);
      setGeminiModel(health.geminiModel);
      setProviders(health.providers);
      if (health.operationalRegion?.id) {
        setActiveRegionId(health.operationalRegion.id);
      }
    } catch {
      setGeminiConfigured(false);
    } finally {
      setIsRefreshingHealth(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    try {
      localStorage.setItem(INCIDENTS_STORAGE_KEY, JSON.stringify(incidents));
    } catch {
      try {
        const compact = incidents.map((inc) => ({
          ...inc,
          media: inc.media.map((m) => ({
            ...m,
            previewUrl: m.previewUrl.startsWith('data:') ? '' : m.previewUrl,
          })),
        }));
        localStorage.setItem(INCIDENTS_STORAGE_KEY, JSON.stringify(compact));
      } catch {
        // Ignore storage quota errors cleanly
      }
    }
  }, [incidents]);

  useEffect(() => {
    try {
      localStorage.setItem(RESOURCES_STORAGE_KEY, JSON.stringify(resources));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [resources]);

  const handleIncidentCreated = (newIncident: Incident) => {
    setIncidents((prev) => [newIncident, ...prev]);
    setSelectedIncidentId(newIncident.incidentId);
  };

  const handleUpdateIncident = (updatedIncident: Incident) => {
    setIncidents((prev) =>
      prev.map((inc) =>
        inc.incidentId === updatedIncident.incidentId ? updatedIncident : inc
      )
    );
  };

  const handleDeleteIncident = (incidentId: string) => {
    setIncidents((prev) => {
      const next = prev.filter((i) => i.incidentId !== incidentId);
      if (selectedIncidentId === incidentId) {
        setSelectedIncidentId(next[0]?.incidentId ?? '');
      }
      return next;
    });
  };

  const handleAddResource = (resource: ResourceItem) => {
    setResources((prev) => [resource, ...prev]);
  };

  const handleUpdateResource = (updated: ResourceItem) => {
    setResources((prev) =>
      prev.map((r) => (r.resourceId === updated.resourceId ? updated : r))
    );
  };

  const handleReviewRecommendation = (
    incidentId: string,
    recommendationId: string,
    decision: 'approved' | 'rejected' | 'pending_review'
  ) => {
    setIncidents((prev) =>
      prev.map((inc) => {
        if (inc.incidentId !== incidentId) return inc;
        return {
          ...inc,
          resourceRecommendations: inc.resourceRecommendations.map((rec) =>
            rec.recommendationId === recommendationId
              ? {
                  ...rec,
                  humanReviewStatus: decision,
                  reviewedAt: new Date().toISOString(),
                }
              : rec
          ),
        };
      })
    );
  };

  const handleClearAllData = () => {
    localStorage.removeItem(INCIDENTS_STORAGE_KEY);
    localStorage.removeItem(RESOURCES_STORAGE_KEY);
    setIncidents(INITIAL_DEMO_INCIDENTS);
    setResources(INITIAL_DEMO_RESOURCES);
    setSelectedIncidentId(INITIAL_DEMO_INCIDENTS[0].incidentId);
    setConfirmClearOpen(false);
  };

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={setActivePage}
        operatingMode={operatingMode}
        onModeChange={setOperatingMode}
        activeRegionId={activeRegionId}
        geminiConfigured={geminiConfigured}
        geminiModel={geminiModel}
        incidents={incidents}
        selectedIncidentId={selectedIncidentId}
        onSelectIncident={setSelectedIncidentId}
      >
        {activePage === 'command-center' && (
          <CommandCenterPage
            incidents={incidents}
            resources={resources}
            activeRegionId={activeRegionId}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
            onNavigate={setActivePage}
            onDeleteIncident={handleDeleteIncident}
          />
        )}

        {activePage === 'analysis' && (
          <AnalysisWorkspacePage
            operatingMode={operatingMode}
            onModeChange={setOperatingMode}
            activeRegionId={activeRegionId}
            geminiConfigured={geminiConfigured}
            resources={resources}
            onIncidentCreated={handleIncidentCreated}
            onUpdateIncident={handleUpdateIncident}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'map' && (
          <Suspense
            fallback={
              <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-700">
                <Loader2 className="h-5 w-5 animate-spin text-blue-700" aria-hidden="true" />
                <span>Loading Tamil Nadu incident map...</span>
              </div>
            }
          >
            <DisasterMapPage
              incidents={incidents}
              resources={resources}
              activeRegionId={activeRegionId}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={setSelectedIncidentId}
            />
          </Suspense>
        )}

        {activePage === 'agents' && (
          <AgentWorkspacePage
            incidents={incidents}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
          />
        )}

        {activePage === 'resources' && (
          <ResourcePlanningPage
            resources={resources}
            incidents={incidents}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
            onAddResource={handleAddResource}
            onUpdateResource={handleUpdateResource}
            onReviewRecommendation={handleReviewRecommendation}
          />
        )}

        {activePage === 'georef' && (
          <GeorefValidationPage
            incidents={incidents}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
          />
        )}

        {activePage === 'reports' && (
          <ReportExportPage
            incidents={incidents}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
          />
        )}

        {activePage === 'integrations' && (
          <IntegrationsSettingsPage
            providers={providers}
            isRefreshing={isRefreshingHealth}
            onRefreshHealth={() => refreshHealth()}
            onRequestClearData={() => setConfirmClearOpen(true)}
          />
        )}
      </AppShell>

      <ConfirmModal
        open={confirmClearOpen}
        title="Delete Local Data & Restore Sample Records?"
        message="This will remove all user-created incidents, uploaded assessment results, and custom resource edits from browser storage, restoring the initial sample records."
        confirmLabel="Delete & Reset"
        danger
        onConfirm={handleClearAllData}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </>
  );
}
