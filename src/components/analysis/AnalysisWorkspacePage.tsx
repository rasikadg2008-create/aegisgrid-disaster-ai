import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileImage,
  Film,
  Loader2,
  MapPin,
  RefreshCw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  geocodeLocation,
  runLiveAnalysis,
  runLiveTemporalComparison,
} from '../../services/apiClient.ts';
import {
  DEMO_CYCLONE_AFTER_IMAGE,
  DEMO_CYCLONE_BEFORE_IMAGE,
  DEMO_EARTHQUAKE_IMAGE,
  DEMO_FLOOD_IMAGE,
} from '../../services/demoData.ts';
import type {
  AppPageId,
  DisasterType,
  Incident,
  PriorityWeights,
  ResourceItem,
  TemporalComparisonResult,
} from '../../types/disaster.ts';
import {
  prepareImageForAnalysis,
  sanitizeFileName,
  urlToBase64Image,
  validateMediaFile,
} from '../../utils/fileValidation.ts';
import {
  GEOLOCATION_LABELS,
  validateCoordinates,
} from '../../utils/geospatial.ts';
import { getOperationalRegion } from '../../config/regions.ts';
import { validateLocationInRegion } from '../../utils/geofence.ts';
import {
  computePriorityAssessment,
  DEFAULT_PRIORITY_WEIGHTS,
  generateResourceRecommendations,
} from '../../utils/priorityEngine.ts';
import { extractVideoFramesIncremental } from '../../utils/videoFrames.ts';
import { GnssLocationPanel } from '../common/GnssLocationPanel.tsx';
import { ImageAnnotator } from '../common/ImageAnnotator.tsx';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface AnalysisWorkspacePageProps {
  operatingMode: 'demo' | 'live';
  onModeChange: (mode: 'demo' | 'live') => void;
  activeRegionId: string;
  geminiConfigured: boolean;
  resources: ResourceItem[];
  onIncidentCreated: (incident: Incident) => void;
  onNavigate: (page: AppPageId) => void;
}

interface UploadedFrame {
  imageId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string;
  previewUrl: string;
  width: number;
  height: number;
  sourceType: 'satellite' | 'drone_uav' | 'ground_photo' | 'video_frame';
  captureTimestamp: string;
}

const AGENT_PIPELINE_STEPS = [
  '1. Image Intelligence Agent',
  '2. Damage Assessment Agent',
  '3. Geospatial Intelligence Agent',
  '4. Accessibility & Spatial Agent',
  '5. Emergency Priority Agent',
  '6. Response Planning Agent',
];

function toSafeIsoTimestamp(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

export function AnalysisWorkspacePage({
  operatingMode,
  onModeChange,
  activeRegionId,
  geminiConfigured,
  resources,
  onIncidentCreated,
  onNavigate,
}: AnalysisWorkspacePageProps) {
  const operationalRegion = getOperationalRegion(activeRegionId);
  const [workspaceTab, setWorkspaceTab] = useState<'assessment' | 'temporal'>(
    'assessment'
  );

  // Incident form state
  const [incidentName, setIncidentName] = useState('');
  const [disasterType, setDisasterType] = useState<DisasterType>('flood');
  const [location, setLocation] = useState('');
  const [latitudeInput, setLatitudeInput] = useState('');
  const [longitudeInput, setLongitudeInput] = useState('');
  const [hasExplicitGps, setHasExplicitGps] = useState(false);
  const [gnssAccuracyMeters, setGnssAccuracyMeters] = useState<number | null>(null);
  const [gnssSourceDisclosure, setGnssSourceDisclosure] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<
    'satellite' | 'drone_uav' | 'ground_photo' | 'video_frame'
  >('drone_uav');
  const [captureTimestamp, setCaptureTimestamp] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [description, setDescription] = useState('');

  // Priority weight configurator
  const [showWeights, setShowWeights] = useState(false);
  const [weights, setWeights] = useState<PriorityWeights>(
    DEFAULT_PRIORITY_WEIGHTS
  );

  // Media uploads
  const [frames, setFrames] = useState<UploadedFrame[]>([]);
  const [videoIntervalSec, setVideoIntervalSec] = useState(3);
  const [videoMaxFrames, setVideoMaxFrames] = useState(3);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Multi-temporal state (Image A vs Image B)
  const [imageA, setImageA] = useState<UploadedFrame | null>(null);
  const [imageB, setImageB] = useState<UploadedFrame | null>(null);
  const [temporalResult, setTemporalResult] =
    useState<TemporalComparisonResult | null>(null);

  // Execution state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisPhaseLabel, setAnalysisPhaseLabel] = useState<string>(
    'Running Agent Pipeline...'
  );
  const [activeAgentStep, setActiveAgentStep] = useState<number>(0);
  const [geocodeStatus, setGeocodeStatus] = useState<string | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<Incident | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitAlertRef = useRef<HTMLDivElement>(null);
  const resultSectionRef = useRef<HTMLElement>(null);

  const reportVisibleError = (message: string) => {
    setErrorMessage(message);
    window.requestAnimationFrame(() => {
      submitAlertRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  const parsedInputCoordCheck =
    latitudeInput.trim() !== '' || longitudeInput.trim() !== ''
      ? validateCoordinates(latitudeInput, longitudeInput)
      : null;

  const liveRegionValidation =
    parsedInputCoordCheck?.valid && parsedInputCoordCheck.coordinates
      ? validateLocationInRegion(parsedInputCoordCheck.coordinates, activeRegionId)
      : null;

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);

    for (const file of Array.from(fileList)) {
      const check = validateMediaFile(file);
      if (!check.valid) {
        setErrorMessage(check.error || 'Invalid file.');
        continue;
      }

      try {
        if (check.kind === 'image') {
          const prepared = await prepareImageForAnalysis(file);
          setFrames((prev) =>
            [
              ...prev,
              {
                imageId: `img-${Date.now()}-${prev.length + 1}`,
                fileName: sanitizeFileName(file.name),
                mimeType: prepared.mimeType,
                base64Data: prepared.base64Data,
                previewUrl: prepared.previewUrl,
                width: prepared.width,
                height: prepared.height,
                sourceType,
                captureTimestamp: toSafeIsoTimestamp(captureTimestamp),
              },
            ].slice(0, 4)
          );
        } else if (check.kind === 'video') {
          setVideoProgress(0);
          const extracted = await extractVideoFramesIncremental(file, {
            intervalSeconds: videoIntervalSec,
            maxFrames: videoMaxFrames,
            onProgress: (pct) => setVideoProgress(pct),
          });
          setSourceType('video_frame');
          setFrames((prev) =>
            [
              ...prev,
              ...extracted.map((f) => ({
                imageId: f.imageId,
                fileName: sanitizeFileName(f.fileName),
                mimeType: f.mimeType,
                base64Data: f.base64Data,
                previewUrl: f.previewUrl,
                width: f.width,
                height: f.height,
                sourceType: 'video_frame' as const,
                captureTimestamp: toSafeIsoTimestamp(captureTimestamp),
              })),
            ].slice(0, 4)
          );
          setVideoProgress(null);
        }
      } catch (err) {
        setVideoProgress(null);
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed processing uploaded media.'
        );
      }
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    await processFiles(e.dataTransfer.files);
  };

  const handleLoadSampleScenario = async (
    preset: 'flood' | 'earthquake' | 'cyclone'
  ) => {
    setErrorMessage(null);
    try {
      const url =
        preset === 'flood'
          ? DEMO_FLOOD_IMAGE
          : preset === 'earthquake'
            ? DEMO_EARTHQUAKE_IMAGE
            : DEMO_CYCLONE_AFTER_IMAGE;

      const prepared = await urlToBase64Image(url);
      const sampleMeta =
        preset === 'flood'
          ? {
              name: 'Adyar Basin Flood Assessment',
              type: 'flood' as DisasterType,
              loc: 'Chennai, Tamil Nadu',
              lat: '13.0762',
              lng: '80.2648',
              desc: 'UAV pass over flooded riverfront neighborhood in Chennai with submerged streets and stranded cars.',
            }
          : preset === 'earthquake'
            ? {
                name: 'Coimbatore Seismic Collapse Survey',
                type: 'earthquake' as DisasterType,
                loc: 'Coimbatore, Tamil Nadu',
                lat: '11.0168',
                lng: '76.9558',
                desc: 'Drone survey of damaged multi-story concrete structure and emergency staging lane in Coimbatore.',
              }
            : {
                name: 'Nagapattinam Cyclone Damage Survey',
                type: 'cyclone' as DisasterType,
                loc: 'Nagapattinam Coast, Tamil Nadu',
                lat: '10.7672',
                lng: '79.8449',
                desc: 'Post-storm aerial orthophoto showing roof damage, downed trees, and coastal surge pooling.',
              };

      setIncidentName(sampleMeta.name);
      setDisasterType(sampleMeta.type);
      setLocation(sampleMeta.loc);
      setLatitudeInput(sampleMeta.lat);
      setLongitudeInput(sampleMeta.lng);
      setHasExplicitGps(false);
      setGnssAccuracyMeters(null);
      setGnssSourceDisclosure(null);
      setDescription(sampleMeta.desc);
      setSourceType('drone_uav');
      setFrames([
        {
          imageId: `sample-${preset}-${Date.now()}`,
          fileName: `sample_${preset}.jpg`,
          mimeType: prepared.mimeType,
          base64Data: prepared.base64Data,
          previewUrl: url,
          width: prepared.width,
          height: prepared.height,
          sourceType: 'drone_uav',
          captureTimestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load sample image.'
      );
    }
  };

  const handleGeocodeLookup = async () => {
    if (!location.trim() || location.trim().length < 2) {
      setGeocodeStatus('Enter a location name first (at least 2 characters).');
      return;
    }
    setIsGeocoding(true);
    setGeocodeStatus(null);
    setErrorMessage(null);
    try {
      const res = await geocodeLocation(location, activeRegionId);
      if (res.found && res.coordinates) {
        setLatitudeInput(res.coordinates.lat.toFixed(5));
        setLongitudeInput(res.coordinates.lng.toFixed(5));
        setHasExplicitGps(false);
        setGnssAccuracyMeters(null);
        setGnssSourceDisclosure(null);
        const regMsg = res.regionValidation ? ` · ${res.regionValidation.message}` : '';
        setGeocodeStatus(
          `Found via ${res.provider}: ${res.displayName ?? location} (${res.attribution})${regMsg}`
        );
      } else {
        setGeocodeStatus(res.error || 'Location not found.');
      }
    } catch (err) {
      setGeocodeStatus(
        err instanceof Error ? err.message : 'Geocoding request failed.'
      );
    } finally {
      setIsGeocoding(false);
    }
  };

  const runDemoSimulatedPipeline = async (
    coordinates: { lat: number; lng: number } | null
  ): Promise<Incident> => {
    for (let i = 0; i < AGENT_PIPELINE_STEPS.length; i++) {
      setActiveAgentStep(i + 1);
      await new Promise((r) => setTimeout(r, 220));
    }

    const now = new Date().toISOString();
    const incidentId = `INC-DEMO-RUN-${Date.now()}`;
    const geoStatus = coordinates
      ? hasExplicitGps
        ? 'verified_gps'
        : 'inferred_user_input'
      : 'unknown';
    const detGeoStatus = coordinates ? 'approximate_incident' : 'unknown';

    const simulatedDetections = [
      {
        detectionId: `det-sim-${Date.now()}-1`,
        objectClass:
          disasterType === 'flood'
            ? 'Flooded street corridor (Simulated)'
            : disasterType === 'earthquake'
              ? 'Damaged structure / debris (Simulated)'
              : 'Affected infrastructure zone (Simulated)',
        boundingBox: { xMin: 180, yMin: 280, xMax: 780, yMax: 840 },
        confidence: 0.82,
        imageId: frames[0].imageId,
        timestamp: now,
        coordinates: null,
        geolocationStatus: detGeoStatus as Incident['geolocationStatus'],
        geolocationLabel: GEOLOCATION_LABELS[detGeoStatus],
        evidenceDescription:
          'DEMO / SIMULATED DATA: Representative sample finding generated in Demo Mode.',
        sourceProvider: 'SimulatedDemo' as const,
      },
    ];

    const simulatedDamage = {
      damageCategory: 'Moderate' as const,
      severity: 'high' as const,
      affectedInfrastructure: ['Local access corridor (Demo)', 'Structures in frame (Demo)'],
      evidence: [
        'DEMO / SIMULATED DATA: Switch to Live AI Mode with GEMINI_API_KEY for real image interpretation.',
      ],
      confidence: 0.78,
      limitations: [
        'Simulated Demo Mode output — uploaded imagery was not analyzed by Gemini AI.',
      ],
    };

    const priority = computePriorityAssessment({
      disasterType,
      detections: simulatedDetections,
      damageAssessment: simulatedDamage,
      nearbyFacilities: [],
      roadSegments: [],
      weights,
    });

    const recs = generateResourceRecommendations({
      incidentName,
      location,
      disasterType,
      priority,
      damage: simulatedDamage,
      availableResources: resources,
      roadSegments: [],
      nearbyFacilities: [],
    });

    const geofence = coordinates
      ? validateLocationInRegion(coordinates, activeRegionId)
      : null;

    return {
      incidentId,
      incidentName: incidentName.trim(),
      disasterType,
      description: description.trim(),
      location: location.trim(),
      coordinates,
      geolocationStatus: geoStatus,
      createdAt: now,
      analyzedAt: now,
      status: 'assessed',
      dataMode: 'demo_simulated',
      visionModelLabel: 'DEMO / SIMULATED DATA — No live AI call executed',
      regionContext: geofence
        ? {
            regionId: geofence.regionId,
            regionName: geofence.regionName,
            districtName: geofence.districtName,
            geofenceVerified: geofence.allowed,
          }
        : undefined,
      gnssAccuracyMeters,
      gnssSourceDisclosure,
      media: frames.map((f) => ({
        imageId: f.imageId,
        fileName: f.fileName,
        mimeType: f.mimeType,
        sourceType: f.sourceType,
        previewUrl: f.previewUrl,
        width: f.width,
        height: f.height,
        captureTimestamp: f.captureTimestamp,
        uploadTimestamp: now,
        exifGps: hasExplicitGps && coordinates ? coordinates : null,
        cameraPose: null,
      })),
      detections: simulatedDetections,
      damageAssessment: simulatedDamage,
      priorityAssessment: priority,
      resourceRecommendations: recs,
      agentResults: AGENT_PIPELINE_STEPS.map((name, idx) => ({
        agentId: `sim-agent-${idx + 1}`,
        agentName: name.replace(/^\d+\.\s*/, ''),
        roleDescription: 'Executed in Demo Mode (Simulated pipeline).',
        status: idx === 2 ? 'warning' : 'completed',
        startTime: now,
        completionTime: now,
        durationMs: 220,
        result: { mode: 'demo_simulated' },
        warnings:
          idx === 2
            ? [GEOLOCATION_LABELS[detGeoStatus]]
            : ['DEMO / SIMULATED DATA'],
        errors: [],
      })),
      riskZones: [],
      nearbyFacilities: [],
      roadSegments: [],
      temporalComparison: null,
      limitations: [
        'DEMO / SIMULATED DATA: Results are illustrative placeholders created in Demo Mode.',
      ],
    };
  };

  const handleStartAnalysis = async () => {
    setErrorMessage(null);

    const missingInputs: string[] = [];
    if (frames.length === 0) {
      missingInputs.push('an uploaded disaster image/video (or sample image)');
    } else if (frames.some((f) => !f.base64Data || f.base64Data.length < 10)) {
      reportVisibleError(
        'Uploaded image data is empty or corrupted. Please re-upload the image and try again.'
      );
      return;
    }
    if (incidentName.trim().length < 3) {
      missingInputs.push('Incident Name (at least 3 characters)');
    }
    if (location.trim().length < 2) {
      missingInputs.push('Disaster Location');
    }
    if (description.trim().length < 5) {
      missingInputs.push('Scenario Description (at least 5 characters)');
    }

    if (missingInputs.length > 0) {
      reportVisibleError(
        `Missing required input(s): ${missingInputs.join(', ')}.`
      );
      return;
    }

    if (latitudeInput.trim() !== '' || longitudeInput.trim() !== '') {
      const check = validateCoordinates(latitudeInput, longitudeInput);
      if (!check.valid) {
        reportVisibleError(check.error || 'Invalid latitude/longitude coordinates.');
        return;
      }
    }

    setIsAnalyzing(true);
    setActiveAgentStep(1);
    setAnalysisPhaseLabel(
      operatingMode === 'live'
        ? 'Contacting Live Gemini AI...'
        : 'Running Demo Agent Pipeline...'
    );

    let progressTimer: number | null = null;

    try {
      let coordinates: { lat: number; lng: number } | null = null;

      if (latitudeInput.trim() !== '' || longitudeInput.trim() !== '') {
        const check = validateCoordinates(latitudeInput, longitudeInput);
        if (!check.valid) {
          reportVisibleError(check.error || 'Invalid coordinates.');
          return;
        }
        coordinates = check.coordinates;
      } else if (operationalRegion.restrictionEnabled) {
        // Auto-resolve coordinates for typed location so regional geofence is always verified
        setAnalysisPhaseLabel(`Verifying location in ${operationalRegion.shortName}...`);
        setIsGeocoding(true);
        try {
          const lookup = await geocodeLocation(location.trim(), activeRegionId);
          if (lookup.found && lookup.coordinates) {
            coordinates = lookup.coordinates;
            setLatitudeInput(lookup.coordinates.lat.toFixed(5));
            setLongitudeInput(lookup.coordinates.lng.toFixed(5));
          } else if (lookup.error) {
            setGeocodeStatus(lookup.error);
          }
        } catch (geoErr) {
          const geoMsg =
            geoErr instanceof Error
              ? geoErr.message
              : 'Location lookup service failed.';
          reportVisibleError(
            `Could not auto-resolve coordinates for "${location.trim()}": ${geoMsg}. Enter latitude/longitude inside ${operationalRegion.shortName}, click "Use Device Location", or select a district preset.`
          );
          return;
        } finally {
          setIsGeocoding(false);
        }
      }

      if (operationalRegion.restrictionEnabled) {
        if (!coordinates) {
          reportVisibleError(
            `Coordinates inside ${operationalRegion.name} are required. Enter latitude/longitude, click "Use Device Location", or click a Quick Tamil Nadu Sector.`
          );
          return;
        }

        const geofenceCheck = validateLocationInRegion(coordinates, activeRegionId);
        if (!geofenceCheck.allowed) {
          reportVisibleError(geofenceCheck.message);
          return;
        }
      }

      setAnalysisPhaseLabel(
        operatingMode === 'live'
          ? 'Sending image to Gemini AI...'
          : 'Running Demo Agent Pipeline...'
      );

      progressTimer =
        operatingMode === 'live'
          ? window.setInterval(() => {
              setActiveAgentStep((prev) => (prev < 5 ? prev + 1 : prev));
            }, 1400)
          : null;

      let resultIncident: Incident;
      if (operatingMode === 'demo') {
        resultIncident = await runDemoSimulatedPipeline(coordinates);
      } else {
        const response = await runLiveAnalysis({
          incidentName: incidentName.trim(),
          disasterType,
          location: location.trim(),
          description: description.trim(),
          coordinates,
          hasExplicitGpsMetadata: hasExplicitGps,
          sourceType,
          captureTimestamp: toSafeIsoTimestamp(captureTimestamp),
          regionId: activeRegionId,
          gnssAccuracyMeters,
          gnssSourceDisclosure,
          priorityWeights: weights,
          images: frames.map((f) => ({
            imageId: f.imageId,
            fileName: f.fileName,
            mimeType: f.mimeType,
            base64Data: f.base64Data,
            width: f.width,
            height: f.height,
          })),
        });
        setActiveAgentStep(6);
        resultIncident = response.incident;
      }

      setLatestResult(resultIncident);
      onIncidentCreated(resultIncident);
      window.requestAnimationFrame(() => {
        resultSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    } catch (err) {
      reportVisibleError(
        err instanceof Error
          ? err.message
          : 'Live AI analysis failed. Check server logs or verify GEMINI_API_KEY.'
      );
    } finally {
      if (progressTimer !== null) clearInterval(progressTimer);
      setIsAnalyzing(false);
    }
  };

  const handleLoadTemporalDemoPair = async () => {
    setErrorMessage(null);
    try {
      const [prepA, prepB] = await Promise.all([
        urlToBase64Image(DEMO_CYCLONE_BEFORE_IMAGE),
        urlToBase64Image(DEMO_CYCLONE_AFTER_IMAGE),
      ]);
      setImageA({
        imageId: 'temporal-a-demo',
        fileName: 'harbor_before_storm.jpg',
        mimeType: prepA.mimeType,
        base64Data: prepA.base64Data,
        previewUrl: DEMO_CYCLONE_BEFORE_IMAGE,
        width: prepA.width,
        height: prepA.height,
        sourceType: 'satellite',
        captureTimestamp: '2026-11-28T10:00:00Z',
      });
      setImageB({
        imageId: 'temporal-b-demo',
        fileName: 'harbor_after_cyclone.jpg',
        mimeType: prepB.mimeType,
        base64Data: prepB.base64Data,
        previewUrl: DEMO_CYCLONE_AFTER_IMAGE,
        width: prepB.width,
        height: prepB.height,
        sourceType: 'satellite',
        captureTimestamp: '2026-11-30T07:45:00Z',
      });
      if (!incidentName) setIncidentName('Coastal Harbor Multi-Temporal Survey');
      if (!location) setLocation('Coastal Harbor District');
      setDisasterType('cyclone');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed loading temporal sample pair.'
      );
    }
  };

  const handleTemporalUpload = async (
    slot: 'A' | 'B',
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateMediaFile(file);
    if (!check.valid || check.kind !== 'image') {
      setErrorMessage(check.error || 'Please choose a JPEG, PNG, or WebP image.');
      return;
    }
    const prepared = await prepareImageForAnalysis(file);
    const frame: UploadedFrame = {
      imageId: `temporal-${slot}-${Date.now()}`,
      fileName: sanitizeFileName(file.name),
      mimeType: prepared.mimeType,
      base64Data: prepared.base64Data,
      previewUrl: prepared.previewUrl,
      width: prepared.width,
      height: prepared.height,
      sourceType: 'satellite',
      captureTimestamp: new Date().toISOString(),
    };
    if (slot === 'A') setImageA(frame);
    else setImageB(frame);
  };

  const handleRunTemporalCompare = async () => {
    setErrorMessage(null);
    if (!imageA || !imageB) {
      setErrorMessage('Please supply both Image A (earlier) and Image B (later).');
      return;
    }
    setIsAnalyzing(true);
    try {
      if (operatingMode === 'demo') {
        await new Promise((r) => setTimeout(r, 500));
        setTemporalResult({
          imageAId: imageA.imageId,
          imageBId: imageB.imageId,
          imageATimestamp: imageA.captureTimestamp,
          imageBTimestamp: imageB.captureTimestamp,
          visibleChanges: [
            'DEMO / SIMULATED DATA: Roof material loss and structural exposure visible in Image B relative to Image A.',
            'Tree canopy reduction and street-level debris accumulation observed in Image B.',
          ],
          unchangedFeatures: [
            'Primary road intersections remain aligned across both passes.',
          ],
          limitations: [
            'Demo Mode simulated comparison.',
            'Images are not orthorectified to a common map projection; pixel-level change detection cannot be assumed.',
          ],
          confidence: 0.81,
          dataSourceMode: 'demo_simulated',
        });
      } else {
        const res = await runLiveTemporalComparison({
          incidentName: incidentName.trim() || 'Temporal Change Analysis',
          disasterType,
          location: location.trim() || 'Unspecified location',
          imageA: {
            imageId: imageA.imageId,
            mimeType: imageA.mimeType,
            base64Data: imageA.base64Data,
            timestamp: imageA.captureTimestamp,
          },
          imageB: {
            imageId: imageB.imageId,
            mimeType: imageB.mimeType,
            base64Data: imageB.base64Data,
            timestamp: imageB.captureTimestamp,
          },
        });
        setTemporalResult(res.comparison);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Temporal comparison failed.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Disaster Analysis Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Ingest aerial, UAV, satellite, or video imagery and run the 6-agent disaster assessment workflow.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1 self-start">
          <button
            type="button"
            onClick={() => setWorkspaceTab('assessment')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              workspaceTab === 'assessment'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Incident Assessment
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab('temporal')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              workspaceTab === 'temporal'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Multi-Temporal Comparison
          </button>
        </div>
      </div>

      {/* Mode Warning if Live Mode selected without Server Key */}
      {operatingMode === 'live' && !geminiConfigured && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm text-amber-100">
              <p className="font-semibold">Live AI key not detected on server</p>
              <p className="text-xs text-amber-200/80 mt-0.5">
                Server reported GEMINI_API_KEY is unset. Live requests will fail transparently rather than falling back silently. Switch to Demo Mode to test the full workflow without an API key.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onModeChange('demo')}
            className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            Switch to Demo Mode
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-red-200">{errorMessage}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStartAnalysis}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
            {operatingMode === 'live' && (
              <button
                type="button"
                onClick={() => {
                  onModeChange('demo');
                  setErrorMessage(null);
                }}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                Use Demo Mode
              </button>
            )}
          </div>
        </div>
      )}

      {workspaceTab === 'assessment' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Media Upload & Previews */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-100">
                  1. Imagery &amp; Video Ingestion
                </h2>
                <span className="text-xs text-slate-400">
                  {frames.length}/4 frames
                </span>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-slate-700 bg-slate-950/60 hover:border-slate-600'
                }`}
              >
                <Upload
                  className="mx-auto h-8 w-8 text-slate-400"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-medium text-slate-200">
                  Drag and drop disaster images or MP4 video
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  JPEG, PNG, WebP (max 10 MB) · MP4 video (max 60 MB, incremental frame extraction)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4"
                  multiple
                  onChange={(e) => processFiles(e.target.files)}
                  className="sr-only"
                  aria-label="Upload disaster images or MP4 video"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-400"
                >
                  Select Files from Device
                </button>
              </div>

              {/* Video Frame Extraction Controls */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Film className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span>Video Frame Extraction Settings</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label
                      htmlFor="video-interval"
                      className="block text-slate-400 mb-1"
                    >
                      Interval (sec)
                    </label>
                    <input
                      id="video-interval"
                      type="number"
                      min={1}
                      max={30}
                      value={videoIntervalSec}
                      onChange={(e) =>
                        setVideoIntervalSec(Math.max(1, Number(e.target.value) || 3))
                      }
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="video-max-frames"
                      className="block text-slate-400 mb-1"
                    >
                      Max Frames (1–4)
                    </label>
                    <input
                      id="video-max-frames"
                      type="number"
                      min={1}
                      max={4}
                      value={videoMaxFrames}
                      onChange={(e) =>
                        setVideoMaxFrames(
                          Math.min(4, Math.max(1, Number(e.target.value) || 3))
                        )
                      }
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                </div>
                {videoProgress !== null && (
                  <div className="pt-1">
                    <div className="flex justify-between text-xs text-sky-300 mb-1">
                      <span>Extracting frames incrementally...</span>
                      <span className="font-mono">{videoProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-500 transition-all"
                        style={{ width: `${videoProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sample Imagery Quick Loaders */}
              <div>
                <p className="text-xs font-medium text-slate-400 mb-2">
                  Or load sample aerial survey imagery:
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadSampleScenario('flood')}
                    className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Flood UAV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleScenario('earthquake')}
                    className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Earthquake
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleScenario('cyclone')}
                    className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Cyclone
                  </button>
                </div>
              </div>

              {/* Uploaded Previews */}
              {frames.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-slate-300">
                    Prepared Frames ({frames.length})
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {frames.map((frame) => (
                      <div
                        key={frame.imageId}
                        className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden"
                      >
                        <div className="relative aspect-video bg-slate-900">
                          <img
                            src={frame.previewUrl}
                            alt={frame.fileName}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFrames((prev) =>
                                prev.filter((f) => f.imageId !== frame.imageId)
                              )
                            }
                            aria-label={`Remove ${frame.fileName}`}
                            className="absolute right-1.5 top-1.5 rounded bg-slate-950/85 p-1 text-slate-300 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="p-2 text-[11px] text-slate-400 truncate font-mono">
                          {frame.fileName} · {frame.width}×{frame.height}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Scenario Metadata, Weights, Execution */}
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-base font-semibold text-slate-100">
                  2. Incident &amp; Geospatial Context
                </h2>
                <span className="text-xs font-medium text-sky-300">
                  Restricted Region: {operationalRegion.name}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inc-name"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Incident Name *
                  </label>
                  <input
                    id="inc-name"
                    type="text"
                    value={incidentName}
                    onChange={(e) => setIncidentName(e.target.value)}
                    placeholder="e.g., Chennai Ward 7 Flood Reconnaissance"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inc-type"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Disaster Type *
                  </label>
                  <select
                    id="inc-type"
                    value={disasterType}
                    onChange={(e) =>
                      setDisasterType(e.target.value as DisasterType)
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="flood">Flood</option>
                    <option value="earthquake">Earthquake</option>
                    <option value="cyclone">Cyclone / Storm</option>
                    <option value="wildfire">Wildfire</option>
                    <option value="landslide">Landslide</option>
                    <option value="industrial">Industrial Hazard</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="inc-location"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Disaster Location ({operationalRegion.shortName}) *
                </label>
                <div className="flex gap-2">
                  <input
                    id="inc-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Cuddalore, Tamil Nadu"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleGeocodeLookup}
                    disabled={isGeocoding}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isGeocoding ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5 text-sky-400" />
                    )}
                    <span>Lookup Coords</span>
                  </button>
                </div>
                {geocodeStatus && (
                  <p className="mt-1.5 text-xs text-slate-400">{geocodeStatus}</p>
                )}

                {/* Quick Tamil Nadu Reference Districts */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">
                    Quick Tamil Nadu Sectors:
                  </span>
                  {operationalRegion.referenceLocations.slice(0, 6).map((ref) => (
                    <button
                      key={ref.district}
                      type="button"
                      onClick={() => {
                        setLocation(`${ref.name}, Tamil Nadu`);
                        setLatitudeInput(ref.coordinates.lat.toFixed(5));
                        setLongitudeInput(ref.coordinates.lng.toFixed(5));
                        setHasExplicitGps(false);
                        setGnssAccuracyMeters(null);
                        setGnssSourceDisclosure(null);
                        setErrorMessage(null);
                      }}
                      className="rounded border border-slate-700/80 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300 hover:border-sky-500/50 hover:text-sky-300"
                    >
                      {ref.district}
                    </button>
                  ))}
                </div>
              </div>

              {/* NavIC-Aware Device GNSS Module */}
              <GnssLocationPanel
                activeRegionId={activeRegionId}
                onCoordinatesAcquired={(fix) => {
                  setLatitudeInput(fix.coordinates.lat.toFixed(6));
                  setLongitudeInput(fix.coordinates.lng.toFixed(6));
                  setHasExplicitGps(fix.accuracyQuality !== 'low');
                  setGnssAccuracyMeters(fix.accuracyMeters);
                  setGnssSourceDisclosure(fix.constellationDisclosure);
                  setErrorMessage(null);
                }}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="inc-lat"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Latitude ({operationalRegion.shortName}) *
                  </label>
                  <input
                    id="inc-lat"
                    type="text"
                    value={latitudeInput}
                    onChange={(e) => setLatitudeInput(e.target.value)}
                    placeholder="e.g., 13.0762"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inc-lng"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Longitude ({operationalRegion.shortName}) *
                  </label>
                  <input
                    id="inc-lng"
                    type="text"
                    value={longitudeInput}
                    onChange={(e) => setLongitudeInput(e.target.value)}
                    placeholder="e.g., 80.2648"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inc-source-type"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Imagery Source
                  </label>
                  <select
                    id="inc-source-type"
                    value={sourceType}
                    onChange={(e) =>
                      setSourceType(
                        e.target.value as
                          | 'satellite'
                          | 'drone_uav'
                          | 'ground_photo'
                          | 'video_frame'
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="drone_uav">Drone / UAV</option>
                    <option value="satellite">Satellite / Aerial</option>
                    <option value="ground_photo">Ground Photo</option>
                    <option value="video_frame">Video Frame</option>
                  </select>
                </div>
              </div>

              {/* Live Turf.js Regional Geofence Feedback */}
              {liveRegionValidation && (
                <div
                  role={liveRegionValidation.allowed ? 'status' : 'alert'}
                  className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                    liveRegionValidation.allowed
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/40 bg-red-500/10 text-red-200'
                  }`}
                >
                  {liveRegionValidation.allowed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{liveRegionValidation.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
                <div>
                  <label
                    htmlFor="inc-timestamp"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Capture Timestamp (UTC / Local)
                  </label>
                  <input
                    id="inc-timestamp"
                    type="datetime-local"
                    value={captureTimestamp}
                    onChange={(e) => setCaptureTimestamp(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-xs text-slate-300 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasExplicitGps}
                    onChange={(e) => setHasExplicitGps(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500"
                  />
                  <span>Coordinates verified from UAV GNSS / EXIF metadata</span>
                </label>
              </div>

              <div>
                <label
                  htmlFor="inc-description"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Scenario Description &amp; Operational Notes *
                </label>
                <textarea
                  id="inc-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what occurred, weather conditions, or specific areas requiring assessment..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {/* Configurable Priority Weights */}
              <div className="border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowWeights((v) => !v)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-sky-400 hover:text-sky-300"
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {showWeights
                      ? 'Hide Priority Scoring Weights'
                      : 'Configure Transparent Priority Scoring Weights'}
                  </span>
                </button>

                {showWeights && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
                    {(
                      [
                        ['peopleInDangerWeight', 'People in Danger'],
                        ['infrastructureDamageWeight', 'Infrastructure Damage'],
                        ['hazardImpactWeight', 'Flood / Hazard Impact'],
                        ['facilityProximityWeight', 'Facility Proximity Gap'],
                        ['accessibilityWeight', 'Road Accessibility Risk'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <div className="flex justify-between mb-1">
                          <label htmlFor={`w-${key}`} className="text-slate-300">
                            {label}
                          </label>
                          <span className="font-mono text-sky-300">
                            {weights[key]}
                          </span>
                        </div>
                        <input
                          id={`w-${key}`}
                          type="range"
                          min={0}
                          max={50}
                          value={weights[key]}
                          onChange={(e) =>
                            setWeights((prev) => ({
                              ...prev,
                              [key]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-sky-500"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Inline Submit Error Alert (always visible near action button) */}
              {errorMessage && (
                <div
                  ref={submitAlertRef}
                  role="alert"
                  className="rounded-lg border border-red-500/50 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-100 flex items-start gap-2.5"
                >
                  <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Privacy Disclosure & Submit */}
              <div className="border-t border-slate-800 pt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-400 max-w-md">
                  {operatingMode === 'live'
                    ? 'In Live AI Mode, compressed imagery and scenario metadata are sent server-side to Gemini API. Never upload classified or personally identifying media.'
                    : 'Demo Mode runs locally with simulated outputs and makes no external AI API requests.'}
                </p>
                <button
                  type="button"
                  onClick={handleStartAnalysis}
                  disabled={isAnalyzing || isGeocoding}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{analysisPhaseLabel}</span>
                    </>
                  ) : (
                    <span>
                      {operatingMode === 'live'
                        ? 'Run Live AI Analysis'
                        : 'Run Demo Analysis'}
                    </span>
                  )}
                </button>
              </div>
            </section>

            {/* Real-time Pipeline Progress */}
            {isAnalyzing && (
              <section
                aria-live="polite"
                className="rounded-xl border border-sky-500/30 bg-slate-900/80 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-sky-300">
                    Agent Orchestrator Executing
                  </h3>
                  <span className="font-mono text-xs text-slate-400">
                    Step {activeAgentStep}/{AGENT_PIPELINE_STEPS.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {AGENT_PIPELINE_STEPS.map((label, idx) => {
                    const stepNum = idx + 1;
                    const done = stepNum < activeAgentStep;
                    const current = stepNum === activeAgentStep;
                    return (
                      <div
                        key={label}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                          done
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : current
                              ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                              : 'border-slate-800 bg-slate-950/50 text-slate-500'
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : current ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{label}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      ) : (
        /* Multi-Temporal Before / After Comparison Mode */
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Multi-Temporal Change Comparison (Image A vs Image B)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Compare an earlier baseline image with a post-event image. Unaligned camera angles limit direct pixel comparison.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadTemporalDemoPair}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              Load Cyclone Before/After Sample
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {(['A', 'B'] as const).map((slot) => {
              const current = slot === 'A' ? imageA : imageB;
              return (
                <div
                  key={slot}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-200">
                      {slot === 'A'
                        ? 'Image A (Earlier Baseline)'
                        : 'Image B (Later Post-Event)'}
                    </span>
                    <label className="cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700">
                      <span>Choose Image</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleTemporalUpload(slot, e)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  {current ? (
                    <div className="space-y-2">
                      <img
                        src={current.previewUrl}
                        alt={`Temporal slot ${slot}`}
                        className="w-full aspect-video object-cover rounded-lg border border-slate-800"
                      />
                      <p className="text-xs font-mono text-slate-400">
                        {current.fileName} · {current.captureTimestamp}
                      </p>
                    </div>
                  ) : (
                    <div className="aspect-video rounded-lg border border-dashed border-slate-800 flex flex-col items-center justify-center text-slate-500 text-xs">
                      <FileImage className="h-6 w-6 mb-1" aria-hidden="true" />
                      <span>No image selected for slot {slot}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunTemporalCompare}
              disabled={isAnalyzing || !imageA || !imageB}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Comparing Imagery...</span>
                </>
              ) : (
                <span>
                  {operatingMode === 'live'
                    ? 'Compare with Gemini AI'
                    : 'Run Demo Comparison'}
                </span>
              )}
            </button>
          </div>

          {temporalResult && (
            <div className="rounded-xl border border-slate-700 bg-slate-950 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Temporal Comparison Findings
                </h3>
                <span className="text-xs font-mono text-sky-300">
                  Confidence: {Math.round(temporalResult.confidence * 100)}% ·{' '}
                  {temporalResult.dataSourceMode === 'demo_simulated'
                    ? 'DEMO / SIMULATED DATA'
                    : 'Live Gemini AI'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
                <div>
                  <p className="font-semibold text-amber-300 mb-1.5">
                    Visible Changes
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-300">
                    {temporalResult.visibleChanges.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-emerald-300 mb-1.5">
                    Unchanged Features
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-300">
                    {temporalResult.unchangedFeatures.map((u, idx) => (
                      <li key={idx}>{u}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-300 mb-1.5">
                    Comparison Limitations
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-400">
                    {temporalResult.limitations.map((l, idx) => (
                      <li key={idx}>{l}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Immediate Assessment Result Summary */}
      {latestResult && workspaceTab === 'assessment' && (
        <section
          ref={resultSectionRef}
          className="rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-4">
            <div>
              <p className="text-xs font-medium text-sky-400">
                Analysis Completed · {latestResult.incidentId}
                {latestResult.regionContext?.districtName
                  ? ` · ${latestResult.regionContext.districtName}, ${latestResult.regionContext.regionName}`
                  : ''}
              </p>
              <h2 className="text-lg font-bold text-slate-100 mt-0.5">
                {latestResult.incidentName}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {latestResult.visionModelLabel}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                level={
                  latestResult.damageAssessment?.damageCategory ??
                  'Unknown / insufficient evidence'
                }
              />
              {latestResult.priorityAssessment && (
                <StatusBadge level={latestResult.priorityAssessment.category} />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {latestResult.media[0] && (
              <ImageAnnotator
                imageUrl={latestResult.media[0].previewUrl}
                altText={latestResult.incidentName}
                detections={latestResult.detections}
                isSimulated={latestResult.dataMode === 'demo_simulated'}
              />
            )}

            <div className="space-y-4 text-sm">
              {Boolean(
                (latestResult.agentResults[0]?.result as { sceneSummary?: string } | null)
                  ?.sceneSummary
              ) && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <h3 className="text-xs font-semibold text-sky-300 mb-1">
                    AI Scene Summary
                  </h3>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {
                      (
                        latestResult.agentResults[0]?.result as {
                          sceneSummary?: string;
                        }
                      ).sceneSummary
                    }
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-1">
                  Damage Evidence ({latestResult.detections.length} visual findings)
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-200 text-xs">
                  {latestResult.damageAssessment?.evidence.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>

              {latestResult.damageAssessment?.affectedInfrastructure &&
                latestResult.damageAssessment.affectedInfrastructure.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-slate-400 mb-1">
                      Affected Infrastructure
                    </h3>
                    <p className="text-xs text-slate-300">
                      {latestResult.damageAssessment.affectedInfrastructure.join(' · ')}
                    </p>
                  </div>
                )}

              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-1">
                  Priority Assessment ({latestResult.priorityAssessment?.score}/100)
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-300 text-xs">
                  {latestResult.priorityAssessment?.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              {latestResult.limitations.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-400 mb-1">
                    Visual &amp; Geospatial Limitations
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-slate-400 text-xs">
                    {latestResult.limitations.slice(0, 3).map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('map')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  Inspect on Map
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('agents')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  View 6-Agent Trace
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('resources')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  Review Resource Proposals
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Export Report
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
