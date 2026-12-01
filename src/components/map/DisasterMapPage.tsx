import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import type { GeoJsonObject } from 'geojson';
import {
  Circle,
  GeoJSON as LeafletGeoJSON,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import {
  AlertTriangle,
  Compass,
  Layers,
  Loader2,
  LocateFixed,
  Navigation,
} from 'lucide-react';
import { getOperationalRegion } from '../../config/regions.ts';
import { computeRoute, type RouteResult } from '../../services/apiClient.ts';
import type {
  Coordinates,
  Incident,
  ResourceItem,
} from '../../types/disaster.ts';
import { validateLocationInRegion } from '../../utils/geofence.ts';
import { GEOLOCATION_LABELS } from '../../utils/geospatial.ts';
import {
  BrowserGeolocationProvider,
  type GnssAcquisitionResult,
} from '../../utils/gnssLocation.ts';
import { ImageAnnotator } from '../common/ImageAnnotator.tsx';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface DisasterMapPageProps {
  incidents: Incident[];
  resources: ResourceItem[];
  activeRegionId: string;
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

function MapViewportController({
  center,
  zoom,
  triggerId,
}: {
  center: Coordinates;
  zoom: number;
  triggerId: number;
}) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], zoom, { animate: true });
  }, [center.lat, center.lng, zoom, triggerId, map]);
  return null;
}

function getSeverityHex(sev?: string): string {
  switch (sev) {
    case 'critical':
      return '#ef4444';
    case 'high':
      return '#f59e0b';
    case 'moderate':
      return '#38bdf8';
    default:
      return '#10b981';
  }
}

function createSymbolIcon(
  kind: 'incident' | 'hospital' | 'shelter' | 'fire' | 'resource' | 'gnss',
  color: string,
  selected = false
): L.DivIcon {
  const ring = selected ? 'stroke="#38bdf8" stroke-width="3"' : 'stroke="#ffffff" stroke-width="1.6"';
  let svg = '';
  const size = selected ? 32 : 26;

  if (kind === 'incident') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <polygon points="14,2 26,14 14,26 2,14" fill="${color}" ${ring}/>
      <rect x="13" y="8" width="2" height="7" rx="1" fill="#ffffff"/>
      <circle cx="14" cy="18.5" r="1.3" fill="#ffffff"/>
    </svg>`;
  } else if (kind === 'hospital') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="3" width="22" height="22" rx="5" fill="#10b981" stroke="#ffffff" stroke-width="1.6"/>
      <rect x="12" y="7" width="4" height="14" rx="1" fill="#ffffff"/>
      <rect x="7" y="12" width="14" height="4" rx="1" fill="#ffffff"/>
    </svg>`;
  } else if (kind === 'shelter') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 3L25 11V24H3V11L14 3Z" fill="#6366f1" stroke="#ffffff" stroke-width="1.6"/>
      <rect x="11" y="15" width="6" height="9" fill="#ffffff" opacity="0.9"/>
    </svg>`;
  } else if (kind === 'fire') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <polygon points="14,3 25,24 3,24" fill="#f97316" stroke="#ffffff" stroke-width="1.6"/>
      <circle cx="14" cy="18" r="2.2" fill="#ffffff"/>
    </svg>`;
  } else if (kind === 'resource') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <circle cx="14" cy="14" r="9" fill="#0ea5e9" stroke="#0f172a" stroke-width="2"/>
      <rect x="10" y="10" width="8" height="8" rx="1.5" fill="#ffffff"/>
    </svg>`;
  } else {
    svg = `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <circle cx="14" cy="14" r="10" fill="rgba(56,189,248,0.28)" stroke="#38bdf8" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="#0284c7" stroke="#ffffff" stroke-width="2"/>
    </svg>`;
  }

  return L.divIcon({
    className: 'aegis-div-icon',
    html: svg,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

export function DisasterMapPage({
  incidents,
  resources,
  activeRegionId,
  selectedIncidentId,
  onSelectIncident,
}: DisasterMapPageProps) {
  const operationalRegion = getOperationalRegion(activeRegionId);

  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [objectTypeFilter, setObjectTypeFilter] = useState<string>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');

  const [layers, setLayers] = useState({
    stateBoundary: true,
    districts: true,
    incidents: true,
    riskZones: true,
    hospitals: true,
    shelters: true,
    fireStations: true,
    roads: true,
    resources: true,
    gnssPosition: true,
  });

  const [activeRoute, setActiveRoute] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const [gnssLoading, setGnssLoading] = useState(false);
  const [gnssResult, setGnssResult] = useState<GnssAcquisitionResult | null>(null);

  const [viewportCenter, setViewportCenter] = useState<Coordinates>(
    operationalRegion.defaultCenter
  );
  const [viewportZoom, setViewportZoom] = useState<number>(
    operationalRegion.defaultZoom
  );
  const [viewportTrigger, setViewportTrigger] = useState(0);

  const selectedIncident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  const districtNames = useMemo(() => {
    return operationalRegion.districtsGeoJson.features
      .map((f) => f.properties.districtName)
      .sort((a, b) => a.localeCompare(b));
  }, [operationalRegion]);

  const objectClasses = useMemo(() => {
    const set = new Set<string>();
    for (const inc of incidents) {
      for (const det of inc.detections) {
        set.add(det.objectClass);
      }
    }
    return Array.from(set);
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      const cat = inc.priorityAssessment?.category.toLowerCase() ?? 'unknown';
      const sevOk = severityFilter === 'all' || cat === severityFilter;
      const objOk =
        objectTypeFilter === 'all' ||
        inc.detections.some((d) => d.objectClass === objectTypeFilter);
      const distOk =
        districtFilter === 'all' ||
        inc.regionContext?.districtName === districtFilter;
      return sevOk && objOk && distOk;
    });
  }, [incidents, severityFilter, objectTypeFilter, districtFilter]);

  const geolocatedIncidents = filteredIncidents.filter(
    (i) => i.coordinates !== null
  );
  const ungeolocatedIncidents = filteredIncidents.filter(
    (i) => i.coordinates === null
  );

  // Sync map focus when user selects a different incident
  useEffect(() => {
    if (selectedIncident?.coordinates) {
      setViewportCenter(selectedIncident.coordinates);
      setViewportZoom(12);
      setViewportTrigger((n) => n + 1);
    }
  }, [selectedIncident?.incidentId]);

  const handleResetToRegionView = () => {
    setViewportCenter(operationalRegion.defaultCenter);
    setViewportZoom(operationalRegion.defaultZoom);
    setViewportTrigger((n) => n + 1);
  };

  const handleLocateDevice = async () => {
    setGnssLoading(true);
    try {
      const provider = new BrowserGeolocationProvider();
      const res = await provider.getCurrentFix();
      setGnssResult(res);
      if (res.fix) {
        setViewportCenter(res.fix.coordinates);
        setViewportZoom(13);
        setViewportTrigger((n) => n + 1);
      }
    } finally {
      setGnssLoading(false);
    }
  };

  const handleComputeRouteToHospital = async () => {
    if (!selectedIncident?.coordinates) return;
    const targetHospital =
      selectedIncident.nearbyFacilities.find((f) => f.type === 'hospital') ??
      selectedIncident.nearbyFacilities[0];
    if (!targetHospital) return;

    setRouteLoading(true);
    try {
      const result = await computeRoute(
        selectedIncident.coordinates,
        targetHospital.coordinates
      );
      setActiveRoute(result);
    } finally {
      setRouteLoading(false);
    }
  };

  const gnssGeofence = gnssResult?.fix
    ? validateLocationInRegion(gnssResult.fix.coordinates, activeRegionId)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            {operationalRegion.shortName} Disaster GIS Map
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            OpenStreetMap + GeoJSON + Turf.js spatial view of {operationalRegion.name}, district boundaries, incidents, risk envelopes, facilities, and GNSS fixes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetToRegionView}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Compass className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>View All {operationalRegion.shortName}</span>
          </button>

          <button
            type="button"
            onClick={handleLocateDevice}
            disabled={gnssLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
          >
            {gnssLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Locate Me (GNSS)</span>
          </button>

          <select
            aria-label="Filter by Tamil Nadu district"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="all">All Districts ({districtNames.length})</option>
            {districtNames.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by detected feature"
            value={objectTypeFilter}
            onChange={(e) => setObjectTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 max-w-[200px]"
          >
            <option value="all">All Detected Features</option>
            {objectClasses.map((oc) => (
              <option key={oc} value={oc}>
                {oc}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* GNSS Status Banner on Map if invoked */}
      {gnssResult && (
        <div
          role={gnssResult.fix ? 'status' : 'alert'}
          className={`rounded-xl border px-4 py-3 text-xs flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between ${
            gnssResult.fix
              ? gnssGeofence?.allowed
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-100'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-100'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {gnssResult.fix ? (
            <>
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Device GNSS Fix: {gnssResult.fix.coordinates.lat.toFixed(6)},{' '}
                  {gnssResult.fix.coordinates.lng.toFixed(6)} · Accuracy: ±
                  {gnssResult.fix.accuracyMeters ?? '?'} m (
                  {gnssResult.fix.accuracyQuality})
                </p>
                <p className="text-slate-300">
                  {gnssGeofence?.message} · {gnssResult.disclosure}
                </p>
              </div>
              {gnssResult.accuracyWarning && (
                <span className="text-amber-300 font-medium shrink-0">
                  Low accuracy warning
                </span>
              )}
            </>
          ) : (
            <span>{gnssResult.message}</span>
          )}
        </div>
      )}

      {/* Main Split Map + Detail Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          {/* Layer Toggles */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
              <Layers className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span>Map Layers:</span>
            </span>
            {(
              [
                ['stateBoundary', 'TN Boundary'],
                ['districts', 'TN Districts (32)'],
                ['incidents', 'Incidents'],
                ['riskZones', 'Affected Areas'],
                ['hospitals', 'Hospitals'],
                ['shelters', 'Shelters'],
                ['fireStations', 'Fire Stations'],
                ['roads', 'Roads & Routes'],
                ['resources', 'Resources'],
                ['gnssPosition', 'Device GNSS'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300"
              >
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={(e) =>
                    setLayers((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-sky-500"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {/* Leaflet Map */}
          <div className="rounded-xl border border-slate-800 overflow-hidden bg-slate-950 h-[540px] relative z-10">
            <MapContainer
              center={[
                operationalRegion.defaultCenter.lat,
                operationalRegion.defaultCenter.lng,
              ]}
              zoom={operationalRegion.defaultZoom}
              scrollWheelZoom
              className="h-full w-full"
            >
              <MapViewportController
                center={viewportCenter}
                zoom={viewportZoom}
                triggerId={viewportTrigger}
              />
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {/* Tamil Nadu Districts GeoJSON Layer */}
              {layers.districts && (
                <LeafletGeoJSON
                  key={`districts-${districtFilter}`}
                  data={operationalRegion.districtsGeoJson as unknown as GeoJsonObject}
                  style={(feature) => {
                    const name = (
                      feature?.properties as { districtName?: string } | undefined
                    )?.districtName;
                    const isHighlighted =
                      districtFilter !== 'all' && name === districtFilter;
                    return {
                      color: isHighlighted ? '#38bdf8' : '#64748b',
                      weight: isHighlighted ? 2.2 : 1,
                      fillColor: isHighlighted ? '#0284c7' : '#334155',
                      fillOpacity: isHighlighted ? 0.16 : 0.04,
                    };
                  }}
                  onEachFeature={(feature, layer) => {
                    const name = (
                      feature.properties as { districtName?: string } | undefined
                    )?.districtName;
                    if (name) {
                      layer.bindTooltip(`${name} District`, {
                        sticky: true,
                        className: 'aegis-district-tooltip',
                      });
                    }
                  }}
                />
              )}

              {/* Tamil Nadu State Boundary GeoJSON Layer */}
              {layers.stateBoundary && (
                <LeafletGeoJSON
                  data={operationalRegion.boundaryGeoJson as unknown as GeoJsonObject}
                  style={{
                    color: '#38bdf8',
                    weight: 2.5,
                    dashArray: '6 4',
                    fillOpacity: 0,
                  }}
                />
              )}

              {/* Risk Zones */}
              {layers.riskZones &&
                geolocatedIncidents.flatMap((inc) =>
                  inc.riskZones.map((zone) => (
                    <Polygon
                      key={zone.id}
                      positions={zone.polygon}
                      pathOptions={{
                        color: getSeverityHex(zone.severity),
                        fillColor: getSeverityHex(zone.severity),
                        fillOpacity: 0.2,
                        weight: 2,
                        dashArray: zone.isSimulated ? '5 4' : undefined,
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-semibold">{zone.name}</p>
                          <p>Area: {zone.areaSqKm} sq km</p>
                          <p>{zone.rationale}</p>
                          <p className="font-medium text-amber-300">
                            {zone.isSimulated
                              ? 'SIMULATED / APPROXIMATE ENVELOPE'
                              : 'OBSERVED AFFECTED AREA'}
                          </p>
                        </div>
                      </Popup>
                    </Polygon>
                  ))
                )}

              {/* Road Segments */}
              {layers.roads &&
                geolocatedIncidents.flatMap((inc) =>
                  inc.roadSegments.map((road) => (
                    <Polyline
                      key={road.id}
                      positions={road.coordinates}
                      pathOptions={{
                        color:
                          road.status === 'reported_disrupted'
                            ? '#ef4444'
                            : '#22c55e',
                        weight: 4,
                        dashArray:
                          road.status === 'reported_disrupted' || road.isSimulated
                            ? '6 6'
                            : undefined,
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-semibold">{road.name}</p>
                          <p>Status: {road.status}</p>
                          <p>{road.note}</p>
                          {road.isSimulated && (
                            <p className="text-amber-300 font-medium">
                              DEMO / SIMULATED ROAD OVERLAY
                            </p>
                          )}
                        </div>
                      </Popup>
                    </Polyline>
                  ))
                )}

              {/* Active Computed OSRM Route */}
              {layers.roads && activeRoute && activeRoute.geometry.length > 1 && (
                <Polyline
                  positions={activeRoute.geometry}
                  pathOptions={{
                    color: '#38bdf8',
                    weight: 4,
                    dashArray: activeRoute.isFallbackStraightLine
                      ? '8 6'
                      : undefined,
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-semibold">{activeRoute.provider}</p>
                      <p>Distance: {activeRoute.distanceKm} km</p>
                      <p>{activeRoute.note}</p>
                    </div>
                  </Popup>
                </Polyline>
              )}

              {/* Facilities with distinct symbols */}
              {geolocatedIncidents.flatMap((inc) =>
                inc.nearbyFacilities
                  .filter((f) => {
                    if (f.type === 'hospital') return layers.hospitals;
                    if (f.type === 'shelter') return layers.shelters;
                    return layers.fireStations;
                  })
                  .map((fac) => {
                    const iconKind =
                      fac.type === 'hospital'
                        ? 'hospital'
                        : fac.type === 'shelter'
                          ? 'shelter'
                          : 'fire';
                    return (
                      <Marker
                        key={`${inc.incidentId}-${fac.id}`}
                        position={[fac.coordinates.lat, fac.coordinates.lng]}
                        icon={createSymbolIcon(iconKind, '#10b981')}
                      >
                        <Popup>
                          <div className="text-xs space-y-1">
                            <p className="font-semibold">{fac.name}</p>
                            <p className="capitalize">Type: {fac.type.replace('_', ' ')}</p>
                            {fac.distanceKm !== undefined && (
                              <p>Distance: {fac.distanceKm} km</p>
                            )}
                            <p
                              className={`font-medium ${
                                fac.isSimulated ? 'text-amber-300' : 'text-emerald-300'
                              }`}
                            >
                              {fac.isSimulated
                                ? 'SIMULATED / DEMO REFERENCE MARKER'
                                : 'VERIFIED FACILITY RECORD'}
                            </p>
                          </div>
                        </Popup>
                      </Marker>
                    );
                  })
              )}

              {/* Staged Resources */}
              {layers.resources &&
                resources
                  .filter((r) => r.coordinates !== null)
                  .map((res) => (
                    <Marker
                      key={res.resourceId}
                      position={[res.coordinates!.lat, res.coordinates!.lng]}
                      icon={createSymbolIcon('resource', '#0ea5e9')}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-semibold">{res.name}</p>
                          <p>
                            {res.quantityAvailable}/{res.quantityTotal} {res.unit}
                          </p>
                          <p>{res.locationName}</p>
                          <p
                            className={`font-medium ${
                              res.isSimulated ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {res.isSimulated
                              ? 'DEMO / SIMULATED RESOURCE'
                              : 'LIVE RESOURCE RECORD'}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                  ))}

              {/* Device GNSS Fix + Accuracy Circle */}
              {layers.gnssPosition && gnssResult?.fix && (
                <>
                  {gnssResult.fix.accuracyMeters !== null && (
                    <Circle
                      center={[
                        gnssResult.fix.coordinates.lat,
                        gnssResult.fix.coordinates.lng,
                      ]}
                      radius={gnssResult.fix.accuracyMeters}
                      pathOptions={{
                        color: '#38bdf8',
                        fillColor: '#38bdf8',
                        fillOpacity: 0.12,
                        weight: 1.5,
                        dashArray: '4 4',
                      }}
                    />
                  )}
                  <Marker
                    position={[
                      gnssResult.fix.coordinates.lat,
                      gnssResult.fix.coordinates.lng,
                    ]}
                    icon={createSymbolIcon('gnss', '#38bdf8')}
                  >
                    <Popup>
                      <div className="text-xs space-y-1 max-w-[230px]">
                        <p className="font-semibold text-sky-300">
                          Your Device Location (GNSS / NavIC-Aware)
                        </p>
                        <p className="font-mono">
                          {gnssResult.fix.coordinates.lat.toFixed(6)},{' '}
                          {gnssResult.fix.coordinates.lng.toFixed(6)}
                        </p>
                        <p>
                          Accuracy: ±{gnssResult.fix.accuracyMeters ?? '?'} m (
                          {gnssResult.fix.accuracyQuality})
                        </p>
                        <p className="text-slate-400">
                          {gnssResult.disclosure}
                        </p>
                      </div>
                    </Popup>
                  </Marker>
                </>
              )}

              {/* Incident Markers */}
              {layers.incidents &&
                geolocatedIncidents.map((inc) => {
                  const isSel = inc.incidentId === selectedIncident?.incidentId;
                  return (
                    <Marker
                      key={inc.incidentId}
                      position={[inc.coordinates!.lat, inc.coordinates!.lng]}
                      icon={createSymbolIcon(
                        'incident',
                        getSeverityHex(inc.damageAssessment?.severity),
                        isSel
                      )}
                      eventHandlers={{
                        click: () => {
                          onSelectIncident(inc.incidentId);
                          setActiveRoute(null);
                        },
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1.5 max-w-[240px]">
                          <p className="font-semibold">{inc.incidentName}</p>
                          {inc.regionContext?.districtName && (
                            <p className="text-sky-300">
                              District: {inc.regionContext.districtName},{' '}
                              {inc.regionContext.regionName}
                            </p>
                          )}
                          <p>
                            Damage:{' '}
                            {inc.damageAssessment?.damageCategory ?? 'Unknown'}
                          </p>
                          <p>
                            Priority: {inc.priorityAssessment?.score ?? '-'}
                            /100 ({inc.priorityAssessment?.category ?? '-'})
                          </p>
                          <p className="text-slate-300">
                            {GEOLOCATION_LABELS[inc.geolocationStatus]}
                          </p>
                          <p
                            className={`font-medium ${
                              inc.dataMode === 'demo_simulated'
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            {inc.dataMode === 'demo_simulated'
                              ? 'DEMO / SIMULATED DATA'
                              : 'LIVE GEMINI AI ANALYSIS'}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
            </MapContainer>
          </div>

          {/* Map Legend distinguishing Real vs Simulated Data & Distinct Symbols */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="font-semibold text-slate-200">
                Symbol Legend:
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rotate-45 bg-red-500 border border-white" />
                <span>Critical Incident (Diamond)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rotate-45 bg-amber-500 border border-white" />
                <span>High-Risk Incident</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-emerald-500 text-[9px] font-bold text-white border border-white">
                  +
                </span>
                <span>Hospital (Demo Ref)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-indigo-500 text-[9px] font-bold text-white border border-white">
                  S
                </span>
                <span>Shelter (Demo Ref)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-orange-500 text-[9px] font-bold text-white border border-white">
                  F
                </span>
                <span>Fire Station (Demo Ref)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-sky-500 border border-slate-900" />
                <span>Resource (Demo)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-sky-400 ring-2 ring-sky-400/40 border border-white" />
                <span>Device GNSS Fix</span>
              </span>
            </div>

            <div className="border-t border-slate-800 pt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-400">
              <span>
                <strong className="text-sky-300">Real / Authoritative:</strong>{' '}
                OSM Basemap, Tamil Nadu State &amp; District GeoJSON, Live Gemini AI Incidents, OSRM Roads, Device GNSS Fix.
              </span>
              <span>
                <strong className="text-amber-300">Simulated / Demo (Dashed):</strong>{' '}
                Demo Incidents, Approximate Risk Envelopes, Reference Facilities &amp; Road Overlays.
              </span>
            </div>
          </div>
        </div>

        {/* Right Side Inspection Panel */}
        <aside className="lg:col-span-4 space-y-4">
          {selectedIncident ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-slate-400">
                    {selectedIncident.incidentId}
                  </p>
                  <h2 className="text-base font-bold text-slate-100 mt-0.5">
                    {selectedIncident.incidentName}
                  </h2>
                </div>
                <StatusBadge
                  level={
                    selectedIncident.priorityAssessment?.category ??
                    'Monitoring'
                  }
                />
              </div>

              {selectedIncident.dataMode === 'demo_simulated' ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  DEMO / SIMULATED DATA — Sample coordinates and facilities are illustrative Tamil Nadu fixtures, not real emergency dispatches.
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  LIVE GEMINI AI ASSESSMENT — Visual analysis derived from uploaded imagery; reference facilities remain simulated placeholders unless live GIS is connected.
                </div>
              )}

              <div className="text-xs space-y-1.5 text-slate-300">
                <p>
                  <span className="text-slate-400">Location:</span>{' '}
                  {selectedIncident.location}
                </p>
                {selectedIncident.regionContext && (
                  <p>
                    <span className="text-slate-400">Region / District:</span>{' '}
                    <span className="text-sky-300 font-medium">
                      {selectedIncident.regionContext.districtName
                        ? `${selectedIncident.regionContext.districtName}, `
                        : ''}
                      {selectedIncident.regionContext.regionName}
                    </span>
                  </p>
                )}
                <p>
                  <span className="text-slate-400">Coordinates:</span>{' '}
                  {selectedIncident.coordinates ? (
                    <span className="font-mono">
                      {selectedIncident.coordinates.lat.toFixed(5)},{' '}
                      {selectedIncident.coordinates.lng.toFixed(5)}
                    </span>
                  ) : (
                    'Unavailable'
                  )}
                </p>
                {selectedIncident.gnssAccuracyMeters !== undefined &&
                  selectedIncident.gnssAccuracyMeters !== null && (
                    <p>
                      <span className="text-slate-400">GNSS Accuracy:</span>{' '}
                      <span className="font-mono">
                        ±{selectedIncident.gnssAccuracyMeters} m
                      </span>
                    </p>
                  )}
                <p className="text-slate-400">
                  {GEOLOCATION_LABELS[selectedIncident.geolocationStatus]}
                </p>
              </div>

              {selectedIncident.media[0] && (
                <ImageAnnotator
                  imageUrl={selectedIncident.media[0].previewUrl}
                  altText={selectedIncident.incidentName}
                  detections={selectedIncident.detections}
                  isSimulated={selectedIncident.dataMode === 'demo_simulated'}
                />
              )}

              {/* Routing Action */}
              {selectedIncident.coordinates &&
                selectedIncident.nearbyFacilities.length > 0 && (
                  <div className="space-y-2 border-t border-slate-800 pt-3">
                    <button
                      type="button"
                      onClick={handleComputeRouteToHospital}
                      disabled={routeLoading}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                    >
                      {routeLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Navigation className="h-3.5 w-3.5" />
                      )}
                      <span>Compute Route to Nearest Reference Facility</span>
                    </button>
                    {activeRoute && (
                      <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs space-y-1">
                        <p className="font-semibold text-sky-300">
                          {activeRoute.provider}
                        </p>
                        <p className="font-mono text-slate-200">
                          Distance: {activeRoute.distanceKm} km
                          {activeRoute.durationMinutes !== null
                            ? ` · Est. ${activeRoute.durationMinutes} min`
                            : ''}
                        </p>
                        <p className="text-slate-400">{activeRoute.note}</p>
                      </div>
                    )}
                  </div>
                )}

              <div className="border-t border-slate-800 pt-3">
                <h3 className="text-xs font-semibold text-slate-400 mb-2">
                  Detected Visual Features ({selectedIncident.detections.length})
                </h3>
                <ul className="space-y-2 text-xs">
                  {selectedIncident.detections.map((d) => (
                    <li
                      key={d.detectionId}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                    >
                      <div className="flex items-center justify-between font-medium text-slate-200">
                        <span>{d.objectClass}</span>
                        <span className="font-mono text-sky-300">
                          {Math.round(d.confidence * 100)}%
                        </span>
                      </div>
                      <p className="text-slate-400 mt-1">
                        {d.evidenceDescription}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {ungeolocatedIncidents.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Ungeolocated Incidents ({ungeolocatedIncidents.length})
                </span>
              </div>
              <p className="text-xs text-slate-400">
                These incidents lack verified or supplied coordinates and are omitted from map pins rather than inventing locations.
              </p>
              <ul className="space-y-1 text-xs">
                {ungeolocatedIncidents.map((u) => (
                  <li key={u.incidentId}>
                    <button
                      type="button"
                      onClick={() => onSelectIncident(u.incidentId)}
                      className="text-sky-400 hover:underline text-left"
                    >
                      {u.incidentName} ({u.location})
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
