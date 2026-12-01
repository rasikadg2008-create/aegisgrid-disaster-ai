import L from 'leaflet';
import type { GeoJsonObject } from 'geojson';
import {
  GeoJSON as LeafletGeoJSON,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
} from 'react-leaflet';
import { getOperationalRegion } from '../../config/regions.ts';
import type { Incident } from '../../types/disaster.ts';

interface DashboardMapPreviewProps {
  incidents: Incident[];
  activeRegionId: string;
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

function getMarkerColor(category?: string): string {
  switch (category?.toLowerCase()) {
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

function createOverviewMarker(color: string, isSelected: boolean): L.DivIcon {
  const size = isSelected ? 26 : 20;
  const stroke = isSelected ? '#1d4ed8' : '#ffffff';
  const strokeWidth = isSelected ? 3 : 2;
  const svg = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="9" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}"/>
  </svg>`;
  return L.divIcon({
    className: 'aegis-div-icon',
    html: svg,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

export function DashboardMapPreview({
  incidents,
  activeRegionId,
  selectedIncidentId,
  onSelectIncident,
}: DashboardMapPreviewProps) {
  const region = getOperationalRegion(activeRegionId);
  const geolocated = incidents.filter((i) => i.coordinates !== null);

  return (
    <div className="h-[280px] w-full rounded-md border border-slate-300 overflow-hidden bg-slate-100 relative z-10">
      <MapContainer
        center={[region.defaultCenter.lat, region.defaultCenter.lng]}
        zoom={region.defaultZoom}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <LeafletGeoJSON
          data={region.boundaryGeoJson as unknown as GeoJsonObject}
          style={{
            color: '#0F2744',
            weight: 2,
            fillColor: '#1d4ed8',
            fillOpacity: 0.05,
          }}
        />
        {geolocated.map((inc) => {
          const isSelected = inc.incidentId === selectedIncidentId;
          const color = getMarkerColor(inc.priorityAssessment?.category);
          return (
            <Marker
              key={inc.incidentId}
              position={[inc.coordinates!.lat, inc.coordinates!.lng]}
              icon={createOverviewMarker(color, isSelected)}
              eventHandlers={{
                click: () => onSelectIncident(inc.incidentId),
              }}
            >
              <Popup>
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-slate-900">{inc.incidentName}</p>
                  <p className="text-slate-700">
                    {inc.regionContext?.districtName
                      ? `${inc.regionContext.districtName}, Tamil Nadu`
                      : inc.location}
                  </p>
                  <p className="text-slate-700">
                    Priority: {inc.priorityAssessment?.category ?? 'Pending'} (
                    {inc.priorityAssessment?.score ?? '-'}/100)
                  </p>
                  <p className="text-slate-600">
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
  );
}
