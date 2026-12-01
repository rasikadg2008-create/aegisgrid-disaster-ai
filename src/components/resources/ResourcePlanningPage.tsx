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
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAvailable, setEditAvailable] = useState<number>(0);

  const selectedIncident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  const filteredResources = resources.filter(
    (r) => typeFilter === 'all' || r.resourceType === typeFilter
  );

  const handleCreateResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newLocation.trim()) {
      setFormError('Enter both a resource name and staging location.');
      return;
    }
    setFormError(null);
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Response Recommendations &amp; Resources
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review suggested response actions for each incident and manage staged response equipment and teams.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          aria-expanded={showAddForm}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-md bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173963] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showAddForm ? 'Close Form' : 'Add Resource'}</span>
        </button>
      </div>

      {/* Mandatory Human Approval Policy Banner */}
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
        <ShieldCheck
          className="h-5 w-5 text-amber-800 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">
            Human approval required before deployment.
          </p>
          <p className="text-amber-900 mt-0.5">
            Response recommendations are advisory proposals only. This application does not automatically dispatch emergency units or issue orders.
          </p>
        </div>
      </div>

      {/* Add Resource Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateResource}
          className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs space-y-4"
          noValidate
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Register Response Resource
          </h2>
          {formError && (
            <p role="alert" className="text-xs font-medium text-red-800">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="res-name"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Resource Name <span className="text-red-700">*</span>
              </label>
              <input
                id="res-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Mobile Relief Unit B"
                className="min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="res-type"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Category
              </label>
              <select
                id="res-type"
                value={newType}
                onChange={(e) => setNewType(e.target.value as ResourceType)}
                className="min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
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
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Quantity
              </label>
              <input
                id="res-qty"
                type="number"
                min={1}
                value={newTotal}
                onChange={(e) => setNewTotal(Number(e.target.value) || 1)}
                className="min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono text-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="res-unit"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Unit Label
              </label>
              <input
                id="res-unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="teams, boats, litres"
                className="min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="res-loc"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Staging Location <span className="text-red-700">*</span>
              </label>
              <input
                id="res-loc"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Depot or District"
                className="min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-md bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173963]"
            >
              Save Resource
            </button>
          </div>
        </form>
      )}

      {/* Proposed Response Recommendations Section */}
      {selectedIncident && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Suggested Response Actions for Incident
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {selectedIncident.incidentName} · Priority{' '}
                {selectedIncident.priorityAssessment?.score ?? '-'}/100 (
                {selectedIncident.priorityAssessment?.category ?? 'Pending'})
              </p>
            </div>
            <select
              aria-label="Select incident for recommendations"
              value={selectedIncident.incidentId}
              onChange={(e) => onSelectIncident(e.target.value)}
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
            >
              {incidents.map((i) => (
                <option key={i.incidentId} value={i.incidentId}>
                  {i.incidentName}
                </option>
              ))}
            </select>
          </div>

          {selectedIncident.resourceRecommendations.length === 0 ? (
            <p className="text-xs text-slate-600">
              No response suggestions generated for this incident yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {selectedIncident.resourceRecommendations.map((rec) => (
                <div
                  key={rec.recommendationId}
                  className="rounded-lg border border-slate-300 bg-slate-50 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-blue-900">
                        {rec.resourceType} · Suggested: {rec.quantitySuggestion}{' '}
                        {rec.unit}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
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

                  <div className="text-xs text-slate-700 space-y-1">
                    <p>
                      <span className="font-semibold text-slate-900">
                        Destination:
                      </span>{' '}
                      {rec.destination}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-900">
                        Rationale:
                      </span>{' '}
                      {rec.rationale}
                    </p>
                    <p className="font-mono text-slate-600">
                      Confidence: {Math.round(rec.confidence * 100)}% · Priority:{' '}
                      {rec.priority}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                    <span className="text-[11px] text-amber-900 font-medium">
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
                        className={`min-h-[36px] inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                          rec.humanReviewStatus === 'approved'
                            ? 'bg-emerald-700 text-white'
                            : 'border border-emerald-700 bg-white text-emerald-800 hover:bg-emerald-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                        className={`min-h-[36px] inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                          rec.humanReviewStatus === 'rejected'
                            ? 'bg-red-700 text-white'
                            : 'border border-red-700 bg-white text-red-800 hover:bg-red-50'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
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
      <section className="rounded-lg border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Response Resource Inventory ({filteredResources.length})
            </h2>
            <p className="text-xs text-slate-600">
              Items marked &ldquo;Sample data&rdquo; are placeholder depot records until replaced with real local inventory.
            </p>
          </div>
          <select
            aria-label="Filter resources by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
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
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Resource
                </th>
                <th scope="col" className="px-4 py-3">
                  Type
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Available / Total
                </th>
                <th scope="col" className="px-4 py-3">
                  Staging Location
                </th>
                <th scope="col" className="px-4 py-3">
                  Linked Incident
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Edit
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredResources.map((res) => (
                <tr key={res.resourceId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    <div>{res.name}</div>
                    {res.isSimulated && (
                      <div className="text-[11px] font-semibold text-amber-800">
                        Sample data — not live operational inventory
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700 text-xs">
                    {res.resourceType}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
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
                          className="min-h-[34px] w-16 rounded border border-slate-400 bg-white px-2 py-1 text-right text-xs text-slate-900"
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
                          className="min-h-[34px] rounded bg-[#0F2744] px-2.5 py-1 text-xs font-semibold text-white"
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
                  <td className="px-4 py-3 text-xs text-slate-700">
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
                      className="min-h-[34px] rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 max-w-[180px]"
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
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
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
