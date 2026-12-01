import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  FileImage,
  FileSpreadsheet,
  Film,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Save,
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
  PriorityCategory,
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
  onUpdateIncident: (incident: Incident) => void;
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

interface FieldErrors {
  frames?: string;
  incidentName?: string;
  location?: string;
  coordinates?: string;
  description?: string;
}

const ASSESSMENT_PIPELINE_STEPS = [
  '1. Visual Feature Review',
  '2. Damage Severity Classification',
  '3. Coordinate & Geofence Check',
  '4. Road & Facility Proximity',
  '5. Priority Scoring',
  '6. Draft Response Proposals',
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
  onUpdateIncident,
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

  // Execution & validation state
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisPhaseLabel, setAnalysisPhaseLabel] = useState<string>(
    'Running assessment...'
  );
  const [activeAgentStep, setActiveAgentStep] = useState<number>(0);
  const [geocodeStatus, setGeocodeStatus] = useState<string | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('');
  const [latestResult, setLatestResult] = useState<Incident | null>(null);

  // Step 7: Officer review / edit confirmed incident details
  const [isEditingResult, setIsEditingResult] = useState(false);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editDisasterType, setEditDisasterType] = useState<DisasterType>('flood');
  const [editPriorityCategory, setEditPriorityCategory] =
    useState<PriorityCategory>('High');
  const [editNotes, setEditNotes] = useState('');
  const [detailsConfirmed, setDetailsConfirmed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitAlertRef = useRef<HTMLDivElement>(null);
  const resultSectionRef = useRef<HTMLElement>(null);

  const reportVisibleError = (message: string, errors?: FieldErrors) => {
    setErrorMessage(message);
    if (errors) setFieldErrors(errors);
    setStatusAnnouncement(`Error: ${message}`);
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

  const handleResetForm = () => {
    setIncidentName('');
    setDisasterType('flood');
    setLocation('');
    setLatitudeInput('');
    setLongitudeInput('');
    setHasExplicitGps(false);
    setGnssAccuracyMeters(null);
    setGnssSourceDisclosure(null);
    setDescription('');
    setFrames([]);
    setFieldErrors({});
    setErrorMessage(null);
    setGeocodeStatus(null);
    setLatestResult(null);
    setDetailsConfirmed(false);
    setIsEditingResult(false);
    setStatusAnnouncement('Assessment form cleared.');
  };

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);
    setFieldErrors((prev) => ({ ...prev, frames: undefined }));

    for (const file of Array.from(fileList)) {
      const check = validateMediaFile(file);
      if (!check.valid) {
        reportVisibleError(check.error || 'Invalid file.', {
          ...fieldErrors,
          frames: check.error || 'Please upload a valid JPEG, PNG, WebP, or MP4 file.',
        });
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
          setStatusAnnouncement(`Added image ${sanitizeFileName(file.name)}.`);
        } else if (check.kind === 'video') {
          setVideoProgress(0);
          setStatusAnnouncement('Extracting video frames...');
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
          setStatusAnnouncement(
            `Extracted ${extracted.length} frames from uploaded video.`
          );
        }
      } catch (err) {
        setVideoProgress(null);
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed processing uploaded media.';
        reportVisibleError(msg, { ...fieldErrors, frames: msg });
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
    setFieldErrors({});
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
                desc: 'Post-storm aerial photo showing roof damage, downed trees, and coastal water pooling.',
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
      setStatusAnnouncement(`Loaded sample ${preset} survey image and details.`);
    } catch (err) {
      reportVisibleError(
        err instanceof Error ? err.message : 'Unable to load sample image.'
      );
    }
  };

  const handleGeocodeLookup = async () => {
    if (!location.trim() || location.trim().length < 2) {
      const msg = 'Enter a place or district name (at least 2 characters) before looking up coordinates.';
      setGeocodeStatus(msg);
      setFieldErrors((prev) => ({ ...prev, location: msg }));
      return;
    }
    setIsGeocoding(true);
    setGeocodeStatus(null);
    setErrorMessage(null);
    setFieldErrors((prev) => ({ ...prev, location: undefined, coordinates: undefined }));
    try {
      const res = await geocodeLocation(location, activeRegionId);
      if (res.found && res.coordinates) {
        setLatitudeInput(res.coordinates.lat.toFixed(5));
        setLongitudeInput(res.coordinates.lng.toFixed(5));
        setHasExplicitGps(false);
        setGnssAccuracyMeters(null);
        setGnssSourceDisclosure(null);
        const regMsg = res.regionValidation ? ` · ${res.regionValidation.message}` : '';
        const statusMsg = `Found via ${res.provider}: ${res.displayName ?? location} (${res.attribution})${regMsg}`;
        setGeocodeStatus(statusMsg);
        setStatusAnnouncement(`Coordinates updated: ${res.coordinates.lat.toFixed(4)}, ${res.coordinates.lng.toFixed(4)}.`);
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
    for (let i = 0; i < ASSESSMENT_PIPELINE_STEPS.length; i++) {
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
            ? 'Flooded street corridor (Sample)'
            : disasterType === 'earthquake'
              ? 'Damaged structure / debris (Sample)'
              : 'Affected infrastructure zone (Sample)',
        boundingBox: { xMin: 180, yMin: 280, xMax: 780, yMax: 840 },
        confidence: 0.82,
        imageId: frames[0].imageId,
        timestamp: now,
        coordinates: null,
        geolocationStatus: detGeoStatus as Incident['geolocationStatus'],
        geolocationLabel: GEOLOCATION_LABELS[detGeoStatus],
        evidenceDescription:
          'Sample data — representative finding generated in Demo Mode.',
        sourceProvider: 'SimulatedDemo' as const,
      },
    ];

    const simulatedDamage = {
      damageCategory: 'Moderate' as const,
      severity: 'high' as const,
      affectedInfrastructure: [
        'Local access corridor (Sample)',
        'Structures in frame (Sample)',
      ],
      evidence: [
        'Sample data — switch to Gemini Assessment Mode with GEMINI_API_KEY for live image review.',
      ],
      confidence: 0.78,
      limitations: [
        'Simulated Demo Mode output — uploaded imagery was not sent to Gemini API.',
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
      visionModelLabel: 'Sample data fallback — no Gemini API request sent',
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
      agentResults: ASSESSMENT_PIPELINE_STEPS.map((name, idx) => ({
        agentId: `sim-agent-${idx + 1}`,
        agentName: name.replace(/^\d+\.\s*/, ''),
        roleDescription: 'Executed in Demo Mode (sample fallback workflow).',
        status: idx === 2 ? 'warning' : 'completed',
        startTime: now,
        completionTime: now,
        durationMs: 220,
        result: { mode: 'demo_simulated' },
        warnings:
          idx === 2
            ? [GEOLOCATION_LABELS[detGeoStatus]]
            : ['Sample data — not live assessment output'],
        errors: [],
      })),
      riskZones: [],
      nearbyFacilities: [],
      roadSegments: [],
      temporalComparison: null,
      limitations: [
        'Sample data — results are illustrative placeholders created in Demo Mode.',
      ],
    };
  };

  const populateResultEditor = (inc: Incident) => {
    setEditName(inc.incidentName);
    setEditLocation(inc.location);
    setEditDisasterType(inc.disasterType);
    setEditPriorityCategory(inc.priorityAssessment?.category ?? 'High');
    setEditNotes(inc.description);
    setDetailsConfirmed(false);
    setIsEditingResult(false);
  };

  const handleStartAnalysis = async () => {
    setErrorMessage(null);
    const nextFieldErrors: FieldErrors = {};
    const missingSummary: string[] = [];

    if (frames.length === 0) {
      nextFieldErrors.frames = 'Upload at least one disaster image or MP4 video (or select a sample survey image).';
      missingSummary.push('disaster image/video');
    } else if (frames.some((f) => !f.base64Data || f.base64Data.length < 10)) {
      const msg = 'Uploaded image data is incomplete. Remove and re-upload the file.';
      reportVisibleError(msg, { frames: msg });
      return;
    }

    if (incidentName.trim().length < 3) {
      nextFieldErrors.incidentName = 'Enter a descriptive incident name (at least 3 characters).';
      missingSummary.push('Incident Name');
    }

    if (location.trim().length < 2) {
      nextFieldErrors.location = `Enter the incident district or place in ${operationalRegion.shortName}.`;
      missingSummary.push('Location');
    }

    if (description.trim().length < 5) {
      nextFieldErrors.description = 'Add brief operational notes (at least 5 characters).';
      missingSummary.push('Scenario Notes');
    }

    if (latitudeInput.trim() !== '' || longitudeInput.trim() !== '') {
      const check = validateCoordinates(latitudeInput, longitudeInput);
      if (!check.valid) {
        nextFieldErrors.coordinates = check.error || 'Enter valid numeric latitude and longitude.';
        missingSummary.push('valid coordinates');
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      reportVisibleError(
        `Please complete the highlighted field(s): ${missingSummary.join(', ')}.`,
        nextFieldErrors
      );
      return;
    }

    setFieldErrors({});
    setIsAnalyzing(true);
    setActiveAgentStep(1);
    setAnalysisPhaseLabel(
      operatingMode === 'live'
        ? 'Submitting image to Gemini API...'
        : 'Running demo assessment...'
    );
    setStatusAnnouncement('Starting disaster assessment...');

    let progressTimer: number | null = null;

    try {
      let coordinates: { lat: number; lng: number } | null = null;

      if (latitudeInput.trim() !== '' || longitudeInput.trim() !== '') {
        const check = validateCoordinates(latitudeInput, longitudeInput);
        if (!check.valid) {
          reportVisibleError(check.error || 'Invalid coordinates.', {
            coordinates: check.error || 'Invalid coordinates.',
          });
          return;
        }
        coordinates = check.coordinates;
      } else if (operationalRegion.restrictionEnabled) {
        setAnalysisPhaseLabel(`Looking up coordinates in ${operationalRegion.shortName}...`);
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
            `Could not resolve coordinates for "${location.trim()}": ${geoMsg}. Enter latitude/longitude inside ${operationalRegion.shortName}, use device location, or choose a district button.`,
            { coordinates: 'Enter latitude and longitude inside Tamil Nadu.' }
          );
          return;
        } finally {
          setIsGeocoding(false);
        }
      }

      if (operationalRegion.restrictionEnabled) {
        if (!coordinates) {
          const msg = `Coordinates inside ${operationalRegion.name} are required. Enter latitude/longitude, use device location, or select a district shortcut.`;
          reportVisibleError(msg, { coordinates: msg });
          return;
        }

        const geofenceCheck = validateLocationInRegion(coordinates, activeRegionId);
        if (!geofenceCheck.allowed) {
          reportVisibleError(geofenceCheck.message, {
            coordinates: geofenceCheck.message,
          });
          return;
        }
      }

      setAnalysisPhaseLabel(
        operatingMode === 'live'
          ? 'Waiting for Gemini API response...'
          : 'Running demo assessment...'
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
      populateResultEditor(resultIncident);
      onIncidentCreated(resultIncident);
      setStatusAnnouncement(
        `Assessment complete for ${resultIncident.incidentName}. Review findings and confirm incident details below.`
      );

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
          : 'Live Gemini API assessment failed. Verify server configuration and try again.'
      );
    } finally {
      if (progressTimer !== null) clearInterval(progressTimer);
      setIsAnalyzing(false);
    }
  };

  const handleSaveConfirmedDetails = () => {
    if (!latestResult) return;
    const updated: Incident = {
      ...latestResult,
      incidentName: editName.trim() || latestResult.incidentName,
      location: editLocation.trim() || latestResult.location,
      disasterType: editDisasterType,
      description: editNotes.trim() || latestResult.description,
      priorityAssessment: latestResult.priorityAssessment
        ? {
            ...latestResult.priorityAssessment,
            category: editPriorityCategory,
          }
        : null,
    };
    setLatestResult(updated);
    onUpdateIncident(updated);
    setDetailsConfirmed(true);
    setIsEditingResult(false);
    setStatusAnnouncement('Incident details and priority confirmed.');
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
      if (!incidentName) setIncidentName('Coastal Harbor Before/After Comparison');
      if (!location) setLocation('Nagapattinam, Tamil Nadu');
      setDisasterType('cyclone');
    } catch (err) {
      reportVisibleError(
        err instanceof Error ? err.message : 'Failed loading sample before/after images.'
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
      reportVisibleError(check.error || 'Please choose a JPEG, PNG, or WebP image.');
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
      reportVisibleError('Upload both Image A (earlier) and Image B (later) to compare.');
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
            'Sample data — roof damage and exposed framing visible in Image B compared to Image A.',
            'Tree canopy loss and road debris observed in Image B.',
          ],
          unchangedFeatures: [
            'Primary road intersections remain aligned across both images.',
          ],
          limitations: [
            'Demo Mode sample comparison.',
            'Images are not orthorectified to a common map projection; pixel-level change detection cannot be assumed.',
          ],
          confidence: 0.81,
          dataSourceMode: 'demo_simulated',
        });
      } else {
        const res = await runLiveTemporalComparison({
          incidentName: incidentName.trim() || 'Temporal Change Comparison',
          disasterType,
          location: location.trim() || 'Tamil Nadu',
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
      reportVisibleError(
        err instanceof Error ? err.message : 'Image comparison failed.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Compute 8-step workflow status for Assessment tab
  const hasMedia = frames.length > 0;
  const hasValidLocation =
    location.trim().length >= 2 &&
    Boolean(parsedInputCoordCheck?.valid && liveRegionValidation?.allowed);
  const hasFilesReviewed = hasMedia && incidentName.trim().length >= 3 && description.trim().length >= 5;
  const hasResult = latestResult !== null;

  const workflowSteps: Array<{
    num: number;
    label: string;
    status: 'completed' | 'active' | 'pending' | 'error';
  }> = [
    {
      num: 1,
      label: 'Upload image or video',
      status: fieldErrors.frames ? 'error' : hasMedia ? 'completed' : 'active',
    },
    {
      num: 2,
      label: 'Confirm location',
      status:
        fieldErrors.location || fieldErrors.coordinates
          ? 'error'
          : hasValidLocation
            ? 'completed'
            : hasMedia
              ? 'active'
              : 'pending',
    },
    {
      num: 3,
      label: 'Review files & notes',
      status:
        fieldErrors.incidentName || fieldErrors.description
          ? 'error'
          : hasFilesReviewed
            ? 'completed'
            : hasValidLocation
              ? 'active'
              : 'pending',
    },
    {
      num: 4,
      label: 'Start assessment',
      status: isAnalyzing ? 'active' : hasResult ? 'completed' : hasFilesReviewed ? 'active' : 'pending',
    },
    {
      num: 5,
      label: 'View response',
      status: hasResult ? 'completed' : 'pending',
    },
    {
      num: 6,
      label: 'Review findings',
      status: hasResult ? 'completed' : 'pending',
    },
    {
      num: 7,
      label: 'Confirm details',
      status: detailsConfirmed ? 'completed' : hasResult ? 'active' : 'pending',
    },
    {
      num: 8,
      label: 'Generate report',
      status: detailsConfirmed ? 'active' : 'pending',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Screen-reader polite status region */}
      <div className="sr-only" aria-live="polite" role="status">
        {statusAnnouncement}
      </div>

      {/* Header + Secondary Navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Image &amp; Video Assessment
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload a disaster image or video, confirm the Tamil Nadu location, and review the structured damage assessment before generating a report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-white p-1"
            role="tablist"
            aria-label="Assessment mode tabs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'assessment'}
              onClick={() => setWorkspaceTab('assessment')}
              className={`min-h-[34px] rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                workspaceTab === 'assessment'
                  ? 'bg-[#0F2744] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Incident Assessment
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'temporal'}
              onClick={() => setWorkspaceTab('temporal')}
              className={`min-h-[34px] rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                workspaceTab === 'temporal'
                  ? 'bg-[#0F2744] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Before / After Comparison
            </button>
          </div>
        </div>
      </div>

      {/* Clear Step-by-Step Workflow Progress Bar (Assessment tab) */}
      {workspaceTab === 'assessment' && (
        <nav
          aria-label="Assessment workflow steps"
          className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
        >
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {workflowSteps.map((step) => (
              <li
                key={step.num}
                className={`rounded-md border px-2.5 py-2 text-xs ${
                  step.status === 'error'
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : step.status === 'completed'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : step.status === 'active'
                        ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-mono text-[11px]">
                  <span>Step {step.num}</span>
                  {step.status === 'completed' && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  )}
                  {step.status === 'error' && (
                    <AlertTriangle className="h-3.5 w-3.5 text-red-700 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <div className="mt-0.5 leading-tight">{step.label}</div>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {/* Server Key Warning if Live Mode Selected Without Key */}
      {operatingMode === 'live' && !geminiConfigured && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="h-5 w-5 text-amber-800 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-sm text-amber-950">
              <p className="font-semibold">
                Gemini API Connection: Server key not configured
              </p>
              <p className="text-xs text-amber-900 mt-0.5">
                GEMINI_API_KEY is unset on the backend server. Live assessments will return an error rather than generating simulated output. You can switch to Demo Mode to test the workflow with sample data.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onModeChange('demo')}
            className="min-h-[38px] rounded-md border border-amber-700 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
          >
            Switch to Demo Mode
          </button>
        </div>
      )}

      {/* Top Error Alert with Retry */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="h-5 w-5 text-red-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-red-950">{errorMessage}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStartAnalysis}
              disabled={isAnalyzing}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-red-400 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
            {operatingMode === 'live' && (
              <button
                type="button"
                onClick={() => {
                  onModeChange('demo');
                  setErrorMessage(null);
                }}
                className="min-h-[36px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Use Demo Mode
              </button>
            )}
          </div>
        </div>
      )}

      {workspaceTab === 'assessment' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Step 1 & Step 3 — Upload & Review Files */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Step 1 &amp; 3: Upload and Review Media
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Upload a disaster image or short MP4 video to begin assessment.
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-slate-700">
                  {frames.length}/4 files
                </span>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                  fieldErrors.frames
                    ? 'border-red-400 bg-red-50/40'
                    : isDragging
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-slate-300 bg-slate-50 hover:border-slate-400'
                }`}
              >
                <Upload
                  className="mx-auto h-7 w-7 text-slate-500"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-semibold text-slate-800">
                  Drag and drop disaster images or MP4 video
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  JPEG, PNG, WebP (up to 10 MB) or MP4 video (up to 60 MB)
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
                  className="mt-4 min-h-[40px] rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Select Files from Device
                </button>
              </div>

              {fieldErrors.frames && (
                <p role="alert" className="text-xs font-medium text-red-800">
                  {fieldErrors.frames}
                </p>
              )}

              {/* Video Frame Extraction Controls */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Film className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  <span>Video Frame Extraction Options</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label
                      htmlFor="video-interval"
                      className="block font-medium text-slate-700 mb-1"
                    >
                      Interval (seconds)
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
                      className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="video-max-frames"
                      className="block font-medium text-slate-700 mb-1"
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
                      className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 font-mono"
                    />
                  </div>
                </div>
                {videoProgress !== null && (
                  <div className="pt-1" aria-live="polite">
                    <div className="flex justify-between text-xs font-medium text-blue-800 mb-1">
                      <span>Extracting video frames...</span>
                      <span className="font-mono">{videoProgress}%</span>
                    </div>
                    <div
                      className="h-2 w-full rounded-full bg-slate-200 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={videoProgress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full bg-blue-700 transition-all"
                        style={{ width: `${videoProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sample Survey Imagery Quick Loaders */}
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">
                  Or load a sample Tamil Nadu survey image:
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadSampleScenario('flood')}
                    className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Flood Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleScenario('earthquake')}
                    className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Earthquake
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSampleScenario('cyclone')}
                    className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Cyclone
                  </button>
                </div>
              </div>

              {/* Uploaded File Review Grid */}
              {frames.length > 0 && (
                <div className="space-y-2.5 border-t border-slate-200 pt-3">
                  <p className="text-xs font-semibold text-slate-800">
                    Uploaded Files Ready for Assessment ({frames.length})
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {frames.map((frame) => (
                      <div
                        key={frame.imageId}
                        className="rounded-md border border-slate-300 bg-slate-50 overflow-hidden"
                      >
                        <div className="relative aspect-video bg-slate-200">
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
                            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center absolute right-1.5 top-1.5 rounded bg-white/95 border border-slate-300 p-1 text-slate-700 hover:text-red-700 hover:border-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="p-2 text-[11px] text-slate-700 truncate font-mono">
                          {frame.fileName} · {frame.width}×{frame.height}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Step 2 & Step 4 — Incident Location, Notes & Start Assessment */}
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Step 2 &amp; 4: Incident Location, Details &amp; Assessment
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Select the incident location within {operationalRegion.name} and enter scenario notes.
                  </p>
                </div>
                <span className="text-xs font-semibold text-blue-800 whitespace-nowrap">
                  Region: {operationalRegion.name}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inc-name"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Incident Name <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="inc-name"
                    type="text"
                    value={incidentName}
                    onChange={(e) => {
                      setIncidentName(e.target.value);
                      if (fieldErrors.incidentName) {
                        setFieldErrors((p) => ({ ...p, incidentName: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.incidentName)}
                    aria-describedby={
                      fieldErrors.incidentName ? 'inc-name-error' : undefined
                    }
                    placeholder="e.g., Chennai Ward 7 Flood Assessment"
                    className={`min-h-[40px] w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 ${
                      fieldErrors.incidentName
                        ? 'border-red-500'
                        : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.incidentName && (
                    <p
                      id="inc-name-error"
                      role="alert"
                      className="mt-1 text-xs font-medium text-red-800"
                    >
                      {fieldErrors.incidentName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="inc-type"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Disaster Type <span className="text-red-700">*</span>
                  </label>
                  <select
                    id="inc-type"
                    value={disasterType}
                    onChange={(e) =>
                      setDisasterType(e.target.value as DisasterType)
                    }
                    className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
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
                  className="block text-xs font-semibold text-slate-800 mb-1.5"
                >
                  Incident Location ({operationalRegion.shortName}){' '}
                  <span className="text-red-700">*</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="inc-location"
                    type="text"
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      if (fieldErrors.location) {
                        setFieldErrors((p) => ({ ...p, location: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.location)}
                    aria-describedby={
                      fieldErrors.location ? 'inc-location-error' : undefined
                    }
                    placeholder="e.g., Cuddalore, Tamil Nadu"
                    className={`min-h-[40px] flex-1 rounded-md border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 ${
                      fieldErrors.location ? 'border-red-500' : 'border-slate-300'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleGeocodeLookup}
                    disabled={isGeocoding}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isGeocoding ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    )}
                    <span>Find Coordinates</span>
                  </button>
                </div>
                {fieldErrors.location && (
                  <p
                    id="inc-location-error"
                    role="alert"
                    className="mt-1 text-xs font-medium text-red-800"
                  >
                    {fieldErrors.location}
                  </p>
                )}
                {geocodeStatus && (
                  <p className="mt-1.5 text-xs text-slate-700" aria-live="polite">
                    {geocodeStatus}
                  </p>
                )}

                {/* Quick Tamil Nadu Reference Districts */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-600 mr-1">
                    District shortcuts:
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
                        setFieldErrors((p) => ({
                          ...p,
                          location: undefined,
                          coordinates: undefined,
                        }));
                      }}
                      className="min-h-[30px] rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:border-blue-600 hover:bg-blue-50 hover:text-blue-900"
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
                  setFieldErrors((p) => ({ ...p, coordinates: undefined }));
                }}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="inc-lat"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Latitude <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="inc-lat"
                    type="text"
                    value={latitudeInput}
                    onChange={(e) => {
                      setLatitudeInput(e.target.value);
                      if (fieldErrors.coordinates) {
                        setFieldErrors((p) => ({ ...p, coordinates: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.coordinates)}
                    aria-describedby={
                      fieldErrors.coordinates ? 'inc-coords-error' : undefined
                    }
                    placeholder="e.g., 13.0762"
                    className={`min-h-[40px] w-full rounded-md border bg-white px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 ${
                      fieldErrors.coordinates ? 'border-red-500' : 'border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="inc-lng"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Longitude <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="inc-lng"
                    type="text"
                    value={longitudeInput}
                    onChange={(e) => {
                      setLongitudeInput(e.target.value);
                      if (fieldErrors.coordinates) {
                        setFieldErrors((p) => ({ ...p, coordinates: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.coordinates)}
                    aria-describedby={
                      fieldErrors.coordinates ? 'inc-coords-error' : undefined
                    }
                    placeholder="e.g., 80.2648"
                    className={`min-h-[40px] w-full rounded-md border bg-white px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 ${
                      fieldErrors.coordinates ? 'border-red-500' : 'border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="inc-source-type"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Image Source Type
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
                    className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="drone_uav">Drone / UAV</option>
                    <option value="satellite">Satellite / Aerial</option>
                    <option value="ground_photo">Ground Photo</option>
                    <option value="video_frame">Video Frame</option>
                  </select>
                </div>
              </div>

              {fieldErrors.coordinates && (
                <p
                  id="inc-coords-error"
                  role="alert"
                  className="text-xs font-medium text-red-800"
                >
                  {fieldErrors.coordinates}
                </p>
              )}

              {/* Live Turf.js Regional Geofence Feedback */}
              {liveRegionValidation && (
                <div
                  role={liveRegionValidation.allowed ? 'status' : 'alert'}
                  className={`rounded-md border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                    liveRegionValidation.allowed
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-red-300 bg-red-50 text-red-950'
                  }`}
                >
                  {liveRegionValidation.allowed ? (
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <span>{liveRegionValidation.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
                <div>
                  <label
                    htmlFor="inc-timestamp"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Capture Date &amp; Time
                  </label>
                  <input
                    id="inc-timestamp"
                    type="datetime-local"
                    value={captureTimestamp}
                    onChange={(e) => setCaptureTimestamp(e.target.value)}
                    className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 pt-4 sm:pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasExplicitGps}
                    onChange={(e) => setHasExplicitGps(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-400 text-blue-700"
                  />
                  <span>Coordinates verified from UAV GNSS / EXIF metadata</span>
                </label>
              </div>

              <div>
                <label
                  htmlFor="inc-description"
                  className="block text-xs font-semibold text-slate-800 mb-1.5"
                >
                  Scenario Description &amp; Field Notes{' '}
                  <span className="text-red-700">*</span>
                </label>
                <textarea
                  id="inc-description"
                  rows={3}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (fieldErrors.description) {
                      setFieldErrors((p) => ({ ...p, description: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={
                    fieldErrors.description ? 'inc-desc-error' : undefined
                  }
                  placeholder="Describe what happened, access conditions, and what needs evaluation..."
                  className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 ${
                    fieldErrors.description ? 'border-red-500' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.description && (
                  <p
                    id="inc-desc-error"
                    role="alert"
                    className="mt-1 text-xs font-medium text-red-800"
                  >
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              {/* Configurable Priority Weights */}
              <div className="border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setShowWeights((v) => !v)}
                  aria-expanded={showWeights}
                  className="min-h-[34px] inline-flex items-center gap-2 text-xs font-semibold text-blue-800 hover:text-blue-950"
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {showWeights
                      ? 'Hide Priority Scoring Weights'
                      : 'Adjust Priority Scoring Weights'}
                  </span>
                </button>

                {showWeights && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs">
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
                          <label
                            htmlFor={`w-${key}`}
                            className="font-medium text-slate-800"
                          >
                            {label}
                          </label>
                          <span className="font-mono font-semibold text-blue-800">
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
                          className="w-full accent-[#0F2744]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Inline Submit Error Alert */}
              {errorMessage && (
                <div
                  ref={submitAlertRef}
                  role="alert"
                  className="rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-950 flex items-start gap-2.5"
                >
                  <AlertTriangle
                    className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Privacy Disclosure & Submit Actions */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <p className="text-xs text-slate-600">
                  {operatingMode === 'live'
                    ? 'Compressed imagery and scenario notes are sent server-side to the Gemini API for assessment. Do not upload classified or personally identifying media.'
                    : 'Demo Mode runs locally with sample placeholders and does not send requests to Gemini API.'}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('command-center')}
                      disabled={isAnalyzing}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Cancel / Dashboard</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetForm}
                      disabled={isAnalyzing}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Form</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartAnalysis}
                    disabled={isAnalyzing || isGeocoding}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-[#0F2744] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#173963] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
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
              </div>
            </section>

            {/* Real-time Assessment Progress */}
            {isAnalyzing && (
              <section
                aria-live="polite"
                className="rounded-lg border border-blue-300 bg-blue-50 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-blue-950">
                    Assessment Workflow Running
                  </h3>
                  <span className="font-mono text-xs font-semibold text-blue-900">
                    Stage {activeAgentStep}/{ASSESSMENT_PIPELINE_STEPS.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ASSESSMENT_PIPELINE_STEPS.map((label, idx) => {
                    const stepNum = idx + 1;
                    const done = stepNum < activeAgentStep;
                    const current = stepNum === activeAgentStep;
                    return (
                      <div
                        key={label}
                        className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
                          done
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : current
                              ? 'border-blue-400 bg-white text-blue-950'
                              : 'border-slate-200 bg-white/70 text-slate-600'
                        }`}
                      >
                        {done ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-emerald-700 shrink-0"
                            aria-hidden="true"
                          />
                        ) : current ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-blue-700 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Clock
                            className="h-3.5 w-3.5 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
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
        /* Before / After Comparison Mode */
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Before &amp; After Image Comparison
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Compare an earlier baseline image with a post-event image. Different camera angles limit direct pixel comparison.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadTemporalDemoPair}
              className="min-h-[38px] rounded-md border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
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
                  className="rounded-lg border border-slate-300 bg-slate-50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {slot === 'A'
                        ? 'Image A (Earlier Baseline)'
                        : 'Image B (Later Post-Event)'}
                    </span>
                    <label className="min-h-[34px] inline-flex items-center cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100">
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
                        alt={`Comparison slot ${slot}`}
                        className="w-full aspect-video object-cover rounded-md border border-slate-300"
                      />
                      <p className="text-xs font-mono text-slate-600">
                        {current.fileName} · {current.captureTimestamp}
                      </p>
                    </div>
                  ) : (
                    <div className="aspect-video rounded-md border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-500 text-xs">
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
              className="min-h-[40px] inline-flex items-center gap-2 rounded-md bg-[#0F2744] px-5 py-2 text-sm font-semibold text-white hover:bg-[#173963] disabled:opacity-50"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Comparing Images...</span>
                </>
              ) : (
                <span>
                  {operatingMode === 'live'
                    ? 'Compare with Gemini API'
                    : 'Run Sample Comparison'}
                </span>
              )}
            </button>
          </div>

          {temporalResult && (
            <div className="rounded-lg border border-slate-300 bg-slate-50 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Comparison Findings
                </h3>
                <span className="text-xs font-mono font-semibold text-blue-800">
                  Confidence: {Math.round(temporalResult.confidence * 100)}% ·{' '}
                  {temporalResult.dataSourceMode === 'demo_simulated'
                    ? 'Sample data'
                    : 'Gemini assessment'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
                <div>
                  <p className="font-semibold text-amber-900 mb-1.5">
                    Visible Changes
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-800">
                    {temporalResult.visibleChanges.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-emerald-900 mb-1.5">
                    Unchanged Features
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-800">
                    {temporalResult.unchangedFeatures.map((u, idx) => (
                      <li key={idx}>{u}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 mb-1.5">
                    Comparison Limitations
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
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

      {/* Steps 5–8: Gemini Response, Findings & Limitations, Confirm/Edit Details, Generate Report */}
      {latestResult && workspaceTab === 'assessment' && (
        <section
          ref={resultSectionRef}
          aria-label="Assessment findings and confirmation"
          className="rounded-lg border border-slate-300 bg-white p-6 shadow-xs space-y-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-semibold text-blue-800">
                Step 5 &amp; 6: Assessment Response · {latestResult.incidentId}
                {latestResult.regionContext?.districtName
                  ? ` · ${latestResult.regionContext.districtName}, ${latestResult.regionContext.regionName}`
                  : ''}
              </p>
              <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                {latestResult.incidentName}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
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
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <h3 className="text-xs font-semibold text-slate-900 mb-1">
                    Gemini Visual Summary
                  </h3>
                  <p className="text-xs text-slate-800 leading-relaxed">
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
                <h3 className="text-xs font-semibold text-slate-800 mb-1">
                  Assessment Findings ({latestResult.detections.length} visual items)
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-800 text-xs">
                  {latestResult.damageAssessment?.evidence.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>

              {latestResult.damageAssessment?.affectedInfrastructure &&
                latestResult.damageAssessment.affectedInfrastructure.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800 mb-1">
                      Potentially Affected Infrastructure
                    </h3>
                    <p className="text-xs text-slate-700">
                      {latestResult.damageAssessment.affectedInfrastructure.join(' · ')}
                    </p>
                  </div>
                )}

              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-1">
                  Suggested Priority Score ({latestResult.priorityAssessment?.score}/100)
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 text-xs">
                  {latestResult.priorityAssessment?.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              {latestResult.limitations.length > 0 && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
                  <h3 className="text-xs font-semibold text-amber-950 mb-1">
                    Assessment Limitations &amp; Uncertainty
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-amber-900 text-xs">
                    {latestResult.limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Step 7: Officer Confirmation / Inline Detail Editing */}
          <div className="rounded-lg border border-slate-300 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Step 7: Confirm or Edit Incident Details
                </h3>
                <p className="text-xs text-slate-600">
                  Verify the incident name, location, hazard type, and priority level before generating an official report.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!isEditingResult && (
                  <button
                    type="button"
                    onClick={() => setIsEditingResult(true)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit Details</span>
                  </button>
                )}
                {!detailsConfirmed && !isEditingResult && (
                  <button
                    type="button"
                    onClick={handleSaveConfirmedDetails}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Confirm Priority &amp; Details</span>
                  </button>
                )}
              </div>
            </div>

            {isEditingResult && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-slate-200 text-xs">
                <div>
                  <label
                    htmlFor="confirm-edit-name"
                    className="block font-semibold text-slate-800 mb-1"
                  >
                    Incident Name
                  </label>
                  <input
                    id="confirm-edit-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="confirm-edit-loc"
                    className="block font-semibold text-slate-800 mb-1"
                  >
                    Location Label
                  </label>
                  <input
                    id="confirm-edit-loc"
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="confirm-edit-type"
                    className="block font-semibold text-slate-800 mb-1"
                  >
                    Disaster Type
                  </label>
                  <select
                    id="confirm-edit-type"
                    value={editDisasterType}
                    onChange={(e) =>
                      setEditDisasterType(e.target.value as DisasterType)
                    }
                    className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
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
                <div>
                  <label
                    htmlFor="confirm-edit-priority"
                    className="block font-semibold text-slate-800 mb-1"
                  >
                    Confirmed Priority
                  </label>
                  <select
                    id="confirm-edit-priority"
                    value={editPriorityCategory}
                    onChange={(e) =>
                      setEditPriorityCategory(e.target.value as PriorityCategory)
                    }
                    className="min-h-[36px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Low">Low</option>
                    <option value="Monitoring">Monitoring</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingResult(false)}
                    className="min-h-[34px] rounded-md border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveConfirmedDetails}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-md bg-[#0F2744] px-3.5 py-1.5 font-semibold text-white hover:bg-[#173963]"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save &amp; Confirm Details</span>
                  </button>
                </div>
              </div>
            )}

            {detailsConfirmed && (
              <p
                role="status"
                className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Incident details and priority ({latestResult.priorityAssessment?.category}) confirmed by operator.
                </span>
              </p>
            )}
          </div>

          {/* Step 8: Generate Report & Follow-Up Views */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                View on Incident Map
              </button>
              <button
                type="button"
                onClick={() => onNavigate('agents')}
                className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                View Workflow Trace
              </button>
              <button
                type="button"
                onClick={() => onNavigate('resources')}
                className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Review Suggested Actions
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-md bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173963]"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Step 8: Generate Assessment Report</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
