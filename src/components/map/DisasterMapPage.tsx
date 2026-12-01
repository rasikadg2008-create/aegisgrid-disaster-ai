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
      return '#b91c1c';
    case 'high':
      return '#c2410c';
    case 'moderate':
      return '#b45309';
    default:
      return '#0f766e';
  }
}

function createSymbolIcon(
  kind: 'incident' | 'hospital' | 'shelter' | 'fire' | 'resource' | 'gnss',
  color: string,
  selected = false
): L.DivIcon {
  const ring = selected
    ? 'stroke="#1d4ed8" stroke-width="3"'
    : 'stroke="#ffffff" stroke-width="1.8"';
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
      <rect x="3" y="3" width="22" height="22" rx="5" fill="#047857" stroke="#ffffff" stroke-width="1.6"/>
      <rect x="12" y="7" width="4" height="14" rx="1" fill="#ffffff"/>
      <rect x="7" y="12" width="14" height="4" rx="1" fill="#ffffff"/>
    </svg>`;
  } else if (kind === 'shelter') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 3L25 11V24H3V11L14 3Z" fill="#3730a3" stroke="#ffffff" stroke-width="1.6"/>
      <rect x="11" y="15" width="6" height="9" fill="#ffffff" opacity="0.9"/>
    </svg>`;
  } else if (kind === 'fire') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <polygon points="14,3 25,24 3,24" fill="#c2410c" stroke="#ffffff" stroke-width="1.6"/>
      <circle cx="14" cy="18" r="2.2" fill="#ffffff"/>
    </svg>`;
  } else if (kind === 'resource') {
    svg = `<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <circle cx="14" cy="14" r="9" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.8"/>
      <rect x="10" y="10" width="8" height="8" rx="1.5" fill="#ffffff"/>
    </svg>`;
  } else {
    svg = `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <circle cx="14" cy="14" r="10" fill="rgba(29,78,216,0.22)" stroke="#1d4ed8" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="#1d4ed8" stroke="#ffffff" stroke-width="2"/>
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {operationalRegion.shortName} Incident Map
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Interactive OpenStreetMap view of {operationalRegion.name}, district boundaries, assessed incidents, reference facilities, and device GNSS location.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetToRegionView}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <Compass className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            <span>Reset View ({operationalRegion.shortName})</span>
          </button>

          <button
            type="button"
            onClick={handleLocateDevice}
            disabled={gnssLoading}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
          >
            {gnssLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Locate Device (GNSS)</span>
          </button>

          <select
            aria-label="Filter by Tamil Nadu district"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
          >
            <option value="all">All Districts ({districtNames.length})</option>
            {districtNames.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by visual finding"
            value={objectTypeFilter}
            onChange={(e) => setObjectTypeFilter(e.target.value)}
            className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 max-w-[200px]"
          >
            <option value="all">All Findings</option>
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
          className={`rounded-lg border px-4 py-3 text-xs flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between ${
            gnssResult.fix
              ? gnssGeofence?.allowed
                ? 'border-blue-300 bg-blue-50 text-blue-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-red-300 bg-red-50 text-red-950'
          }`}
        >
          {gnssResult.fix ? (
            <>
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Device Location: {gnssResult.fix.coordinates.lat.toFixed(6)},{' '}
                  {gnssResult.fix.coordinates.lng.toFixed(6)} · Accuracy: ±
                  {gnssResult.fix.accuracyMeters ?? '?'} m (
                  {gnssResult.fix.accuracyQuality})
                </p>
                <p className="text-slate-700">
                  {gnssGeofence?.message} · {gnssResult.disclosure}
                </p>
              </div>
              {gnssResult.accuracyWarning && (
                <span className="text-amber-900 font-semibold shrink-0">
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
          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-xs flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Layers className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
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
                className="inline-flex items-center gap-1.5 cursor-pointer text-slate-800 font-medium"
              >
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={(e) =>
                    setLayers((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-400 text-blue-700"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {/* Leaflet Map */}
          <div className="rounded-lg border border-slate-300 overflow-hidden bg-slate-100 h-[540px] relative z-10 shadow-xs">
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
                      color: isHighlighted ? '#1d4ed8' : '#475569',
                      weight: isHighlighted ? 2.4 : 1,
                      fillColor: isHighlighted ? '#2563eb' : '#64748b',
                      fillOpacity: isHighlighted ? 0.14 : 0.03,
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
                    color: '#0F2744',
                    weight: 2.5,
                    dashArray: '6 4',
                    fillOpacity: 0,
                  }}
                />
              )}

              {/* Affected Zones */}
              {layers.riskZones &&
                geolocatedIncidents.flatMap((inc) =>
                  inc.riskZones.map((zone) => (
                    <Polygon
                      key={zone.id}
                      positions={zone.polygon}
                      pathOptions={{
                        color: getSeverityHex(zone.severity),
                        fillColor: getSeverityHex(zone.severity),
                        fillOpacity: 0.18,
                        weight: 2,
                        dashArray: zone.isSimulated ? '5 4' : undefined,
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-semibold text-slate-900">{zone.name}</p>
                          <p>Area: {zone.areaSqKm} sq km</p>
                          <p>{zone.rationale}</p>
                          <p className="font-semibold text-amber-800">
                            {zone.isSimulated
                              ? 'Sample data — approximate boundary'
                              : 'Observed affected area'}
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
                            ? '#b91c1c'
                            : '#15803d',
                        weight: 4,
                        dashArray:
                          road.status === 'reported_disrupted' || road.isSimulated
                            ? '6 6'
                            : undefined,
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-semibold text-slate-900">{road.name}</p>
                          <p>Status: {road.status}</p>
                          <p>{road.note}</p>
                          {road.isSimulated && (
                            <p className="text-amber-800 font-semibold">
                              Sample data — road status placeholder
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
                    color: '#1d4ed8',
                    weight: 4,
                    dashArray: activeRoute.isFallbackStraightLine
                      ? '8 6'
                      : undefined,
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-slate-900">{activeRoute.provider}</p>
                      <p>Distance: {activeRoute.distanceKm} km</p>
                      <p>{activeRoute.note}</p>
                    </div>
                  </Popup>
                </Polyline>
              )}

              {/* Facilities */}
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
                        icon={createSymbolIcon(iconKind, '#047857')}
                      >
                        <Popup>
                          <div className="text-xs space-y-1">
                            <p className="font-semibold text-slate-900">{fac.name}</p>
                            <p className="capitalize">Type: {fac.type.replace('_', ' ')}</p>
                            {fac.distanceKm !== undefined && (
                              <p>Distance: {fac.distanceKm} km</p>
                            )}
                            <p
                              className={`font-semibold ${
                                fac.isSimulated ? 'text-amber-800' : 'text-emerald-800'
                              }`}
                            >
                              {fac.isSimulated
                                ? 'Sample data — reference marker'
                                : 'Verified facility record'}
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
                      icon={createSymbolIcon('resource', '#1d4ed8')}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-semibold text-slate-900">{res.name}</p>
                          <p>
                            {res.quantityAvailable}/{res.quantityTotal} {res.unit}
                          </p>
                          <p>{res.locationName}</p>
                          <p
                            className={`font-semibold ${
                              res.isSimulated ? 'text-amber-800' : 'text-emerald-800'
                            }`}
                          >
                            {res.isSimulated
                              ? 'Sample data — not live inventory'
                              : 'User-entered resource'}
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
                        color: '#1d4ed8',
                        fillColor: '#1d4ed8',
                        fillOpacity: 0.14,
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
                    icon={createSymbolIcon('gnss', '#1d4ed8')}
                  >
                    <Popup>
                      <div className="text-xs space-y-1 max-w-[230px]">
                        <p className="font-semibold text-blue-900">
                          Device Location (GNSS / NavIC-Compatible)
                        </p>
                        <p className="font-mono">
                          {gnssResult.fix.coordinates.lat.toFixed(6)},{' '}
                          {gnssResult.fix.coordinates.lng.toFixed(6)}
                        </p>
                        <p>
                          Accuracy: ±{gnssResult.fix.accuracyMeters ?? '?'} m (
                          {gnssResult.fix.accuracyQuality})
                        </p>
                        <p className="text-slate-600">{gnssResult.disclosure}</p>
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
                          <p className="font-semibold text-slate-900">
                            {inc.incidentName}
                          </p>
                          {inc.regionContext?.districtName && (
                            <p className="text-blue-900 font-medium">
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
                          <p className="text-slate-700">
                            {GEOLOCATION_LABELS[inc.geolocationStatus]}
                          </p>
                          <p
                            className={`font-semibold ${
                              inc.dataMode === 'demo_simulated'
                                ? 'text-amber-800'
                                : 'text-emerald-800'
                            }`}
                          >
                            {inc.dataMode === 'demo_simulated'
                              ? 'Sample data'
                              : 'Gemini assessment'}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
            </MapContainer>
          </div>

          {/* Map Legend */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs space-y-2.5 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="font-semibold text-slate-900">Map Symbols:</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rotate-45 bg-red-700 border border-white shadow-xs" />
                <span>Critical Incident</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rotate-45 bg-orange-700 border border-white shadow-xs" />
                <span>High-Priority Incident</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-emerald-700 text-[9px] font-bold text-white">
                  +
                </span>
                <span>Hospital (Sample Ref)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-indigo-800 text-[9px] font-bold text-white">
                  S
                </span>
                <span>Shelter (Sample Ref)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-orange-700 text-[9px] font-bold text-white">
                  F
                </span>
                <span>Fire Station (Sample Ref)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-blue-700 border border-white" />
                <span>Resource Depot (Sample)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-blue-700 ring-2 ring-blue-300 border border-white" />
                <span>Device GNSS Location</span>
              </span>
            </div>

            <div className="border-t border-slate-200 pt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-600">
              <span>
                <strong className="text-slate-900">Authoritative / Live:</strong>{' '}
                OpenStreetMap basemap, Tamil Nadu state &amp; district GeoJSON, Gemini assessment incidents, OSRM routing, device GNSS location.
              </span>
              <span>
                <strong className="text-amber-900">Sample Data (Dashed):</strong>{' '}
                Sample training incidents, approximate affected envelopes, placeholder facilities &amp; road overlays.
              </span>
            </div>
          </div>
        </div>

        {/* Right Side Inspection Panel */}
        <aside className="lg:col-span-4 space-y-4">
          {selectedIncident ? (
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    {selectedIncident.incidentId}
                  </p>
                  <h2 className="text-base font-bold text-slate-900 mt-0.5">
                    {selectedIncident.incidentName}
                  </h2>
                </div>
                <StatusBadge
                  level={
                    selectedIncident.priorityAssessment?.category ?? 'Monitoring'
                  }
                />
              </div>

              {selectedIncident.dataMode === 'demo_simulated' ? (
                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 font-medium">
                  Sample data — not live operational information. Coordinates and reference facilities are illustrative Tamil Nadu fixtures.
                </div>
              ) : (
                <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-950 font-medium">
                  Gemini Assessment — visual findings generated from uploaded imagery; reference facilities remain sample placeholders unless live GIS is connected.
                </div>
              )}

              <div className="text-xs space-y-1.5 text-slate-700">
                <p>
                  <span className="font-semibold text-slate-900">Location:</span>{' '}
                  {selectedIncident.location}
                </p>
                {selectedIncident.regionContext && (
                  <p>
                    <span className="font-semibold text-slate-900">
                      Region / District:
                    </span>{' '}
                    <span className="text-blue-900 font-semibold">
                      {selectedIncident.regionContext.districtName
                        ? `${selectedIncident.regionContext.districtName}, `
                        : ''}
                      {selectedIncident.regionContext.regionName}
                    </span>
                  </p>
                )}
                <p>
                  <span className="font-semibold text-slate-900">
                    Coordinates:
                  </span>{' '}
                  {selectedIncident.coordinates ? (
                    <span className="font-mono text-slate-900">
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
                      <span className="font-semibold text-slate-900">
                        GNSS Accuracy:
                      </span>{' '}
                      <span className="font-mono">
                        ±{selectedIncident.gnssAccuracyMeters} m
                      </span>
                    </p>
                  )}
                <p className="text-slate-600">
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
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <button
                      type="button"
                      onClick={handleComputeRouteToHospital}
                      disabled={routeLoading}
                      className="min-h-[38px] w-full inline-flex items-center justify-center gap-2 rounded-md border border-blue-700 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
                    >
                      {routeLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Calculate Route to Nearest Reference Facility</span>
                    </button>
                    {activeRoute && (
                      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                        <p className="font-semibold text-blue-900">
                          {activeRoute.provider}
                        </p>
                        <p className="font-mono font-semibold text-slate-900">
                          Distance: {activeRoute.distanceKm} km
                          {activeRoute.durationMinutes !== null
                            ? ` · Est. ${activeRoute.durationMinutes} min`
                            : ''}
                        </p>
                        <p className="text-slate-600">{activeRoute.note}</p>
                      </div>
                    )}
                  </div>
                )}

              <div className="border-t border-slate-200 pt-3">
                <h3 className="text-xs font-semibold text-slate-800 mb-2">
                  Assessment Findings ({selectedIncident.detections.length})
                </h3>
                <ul className="space-y-2 text-xs">
                  {selectedIncident.detections.map((d) => (
                    <li
                      key={d.detectionId}
                      className="rounded-md border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-900">
                        <span>{d.objectClass}</span>
                        <span className="font-mono text-blue-800">
                          {Math.round(d.confidence * 100)}%
                        </span>
                      </div>
                      <p className="text-slate-700 mt-1">
                        {d.evidenceDescription}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {ungeolocatedIncidents.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Incidents Without Coordinates ({ungeolocatedIncidents.length})
                </span>
              </div>
              <p className="text-xs text-amber-900">
                These incidents have no verified or supplied coordinates and are excluded from map pins rather than estimating locations.
              </p>
              <ul className="space-y-1 text-xs">
                {ungeolocatedIncidents.map((u) => (
                  <li key={u.incidentId}>
                    <button
                      type="button"
                      onClick={() => onSelectIncident(u.incidentId)}
                      className="text-blue-900 font-semibold hover:underline text-left"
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
