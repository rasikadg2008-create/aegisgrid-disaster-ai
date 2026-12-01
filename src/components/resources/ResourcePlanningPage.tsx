import { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  Incident,
  ResourceItem,
  ResourceType,
} from '../../types/disaster.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface ResourcePlanningPageProps {
  resources: ResourceItem[];
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
  onAddResource: (resource: ResourceItem) => void;
  onUpdateResource: (resource: ResourceItem) => void;
  onReviewRecommendation: (
    incidentId: string,
    recommendationId: string,
    decision: 'approved' | 'rejected' | 'pending_review'
  ) => void;
}

const RESOURCE_TYPES: ResourceType[] = [
  'Rescue team',
  'Medical team',
  'Ambulance',
  'Rescue vehicle',
  'Boat',
  'Food supply',
  'Drinking water',
  'Medical kit',
  'Temporary shelter',
];

export function ResourcePlanningPage({
  resources,
  incidents,
  selectedIncidentId,
  onSelectIncident,
  onAddResource,
  onUpdateResource,
  onReviewRecommendation,
}: ResourcePlanningPageProps) {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form fields
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ResourceType>('Rescue team');
  const [newTotal, setNewTotal] = useState(4);
  const [newUnit, setNewUnit] = useState('teams');
  const [newLocation, setNewLocation] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAvailable, setEditAvailable] = useState<number>(0);

  const selectedIncident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  const filteredResources = resources.filter(
    (r) => typeFilter === 'all' || r.resourceType === typeFilter
  );

  const handleCreateResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newLocation.trim()) return;
    const item: ResourceItem = {
      resourceId: `res-user-${Date.now()}`,
      name: newName.trim(),
      resourceType: newType,
      quantityTotal: Math.max(1, newTotal),
      quantityAvailable: Math.max(1, newTotal),
      unit: newUnit.trim() || 'units',
      locationName: newLocation.trim(),
      coordinates: null,
      status: 'available',
      linkedIncidentId: null,
      isSimulated: false,
    };
    onAddResource(item);
    setNewName('');
    setNewLocation('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Emergency Resource Planning &amp; Allocation
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage available emergency response assets and review AI-generated decision-support proposals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showAddForm ? 'Close Form' : 'Add Resource'}</span>
        </button>
      </div>

      {/* Mandatory Human-in-the-Loop Policy Banner */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-100">
        <ShieldCheck
          className="h-5 w-5 text-amber-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">
            Human approval required before deployment.
          </p>
          <p className="text-amber-200/80 mt-0.5">
            AI recommendations are decision-support proposals only. This platform never automatically dispatches units or transmits emergency orders.
          </p>
        </div>
      </div>

      {/* Add Resource Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateResource}
          className="rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-100">
            Register Response Resource
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="res-name"
                className="block text-xs text-slate-300 mb-1"
              >
                Resource Name *
              </label>
              <input
                id="res-name"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Mobile Relief Unit B"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="res-type"
                className="block text-xs text-slate-300 mb-1"
              >
                Category
              </label>
              <select
                id="res-type"
                value={newType}
                onChange={(e) => setNewType(e.target.value as ResourceType)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                {RESOURCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="res-qty"
                className="block text-xs text-slate-300 mb-1"
              >
                Quantity
              </label>
              <input
                id="res-qty"
                type="number"
                min={1}
                value={newTotal}
                onChange={(e) => setNewTotal(Number(e.target.value) || 1)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="res-unit"
                className="block text-xs text-slate-300 mb-1"
              >
                Unit Label
              </label>
              <input
                id="res-unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="teams, boats, litres"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="res-loc"
                className="block text-xs text-slate-300 mb-1"
              >
                Staging Location *
              </label>
              <input
                id="res-loc"
                required
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Depot or District"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
            >
              Save Resource
            </button>
          </div>
        </form>
      )}

      {/* AI Recommendations Section */}
      {selectedIncident && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Recommended Allocations for Incident
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedIncident.incidentName} · Priority{' '}
                {selectedIncident.priorityAssessment?.score ?? '-'}/100 (
                {selectedIncident.priorityAssessment?.category ?? 'Pending'})
              </p>
            </div>
            <select
              aria-label="Select incident for recommendations"
              value={selectedIncident.incidentId}
              onChange={(e) => onSelectIncident(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              {incidents.map((i) => (
                <option key={i.incidentId} value={i.incidentId}>
                  {i.incidentName}
                </option>
              ))}
            </select>
          </div>

          {selectedIncident.resourceRecommendations.length === 0 ? (
            <p className="text-xs text-slate-400">
              No recommendations generated for this incident yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {selectedIncident.resourceRecommendations.map((rec) => (
                <div
                  key={rec.recommendationId}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-sky-400">
                        {rec.resourceType} · Suggested: {rec.quantitySuggestion}{' '}
                        {rec.unit}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-100 mt-0.5">
                        {rec.recommendedAction}
                      </h3>
                    </div>
                    <StatusBadge
                      level={
                        rec.humanReviewStatus === 'approved'
                          ? 'Approved'
                          : rec.humanReviewStatus === 'rejected'
                            ? 'Rejected'
                            : 'Pending Review'
                      }
                    />
                  </div>

                  <div className="text-xs text-slate-300 space-y-1">
                    <p>
                      <span className="text-slate-400">Destination:</span>{' '}
                      {rec.destination}
                    </p>
                    <p>
                      <span className="text-slate-400">Rationale:</span>{' '}
                      {rec.rationale}
                    </p>
                    <p className="font-mono text-slate-400">
                      Confidence: {Math.round(rec.confidence * 100)}% · Priority:{' '}
                      {rec.priority}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                    <span className="text-[11px] text-amber-300 font-medium">
                      {rec.disclaimer}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onReviewRecommendation(
                            selectedIncident.incidentId,
                            rec.recommendationId,
                            'approved'
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                          rec.humanReviewStatus === 'approved'
                            ? 'bg-emerald-600 text-white'
                            : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onReviewRecommendation(
                            selectedIncident.incidentId,
                            rec.recommendationId,
                            'rejected'
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                          rec.humanReviewStatus === 'rejected'
                            ? 'bg-red-600 text-white'
                            : 'border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Inventory Table */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold text-slate-100">
            Response Resource Inventory ({filteredResources.length})
          </h2>
          <select
            aria-label="Filter resources by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="all">All Categories</option>
            {RESOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-xs font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Available / Total</th>
                <th className="px-4 py-3">Staging Location</th>
                <th className="px-4 py-3">Linked Incident</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredResources.map((res) => (
                <tr key={res.resourceId} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3 font-medium text-slate-100">
                    <div>{res.name}</div>
                    {res.isSimulated && (
                      <div className="text-[11px] text-amber-300">
                        DEMO / SIMULATED DATA
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-300 text-xs">
                    {res.resourceType}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                    {editingId === res.resourceId ? (
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={res.quantityTotal}
                          value={editAvailable}
                          onChange={(e) =>
                            setEditAvailable(Number(e.target.value) || 0)
                          }
                          aria-label={`Available quantity for ${res.name}`}
                          className="w-16 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-right text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateResource({
                              ...res,
                              quantityAvailable: Math.min(
                                res.quantityTotal,
                                Math.max(0, editAvailable)
                              ),
                            });
                            setEditingId(null);
                          }}
                          className="rounded bg-sky-600 px-2 py-1 text-xs text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <span>
                        {res.quantityAvailable} / {res.quantityTotal} {res.unit}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-300">
                    {res.locationName}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <select
                      aria-label={`Link ${res.name} to incident`}
                      value={res.linkedIncidentId ?? ''}
                      onChange={(e) =>
                        onUpdateResource({
                          ...res,
                          linkedIncidentId: e.target.value || null,
                          status: e.target.value ? 'staged' : 'available',
                        })
                      }
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 max-w-[180px]"
                    >
                      <option value="">Unassigned</option>
                      {incidents.map((inc) => (
                        <option key={inc.incidentId} value={inc.incidentId}>
                          {inc.incidentName}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge level={res.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(res.resourceId);
                        setEditAvailable(res.quantityAvailable);
                      }}
                      aria-label={`Edit availability for ${res.name}`}
                      className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
