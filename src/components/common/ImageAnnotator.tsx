import { useState } from 'react';
import { Eye, EyeOff, ImageOff } from 'lucide-react';
import type { Detection } from '../../types/disaster.ts';

interface ImageAnnotatorProps {
  imageUrl: string;
  altText: string;
  detections: Detection[];
  isSimulated: boolean;
  selectedDetectionId?: string | null;
  onSelectDetection?: (detectionId: string) => void;
}

export function ImageAnnotator({
  imageUrl,
  altText,
  detections,
  isSimulated,
  selectedDetectionId,
  onSelectDetection,
}: ImageAnnotatorProps) {
  const [showBoxes, setShowBoxes] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);

  const boxDetections = detections.filter((d) => d.boundingBox !== null);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
        <span>
          {isSimulated
            ? 'DEMO / SIMULATED DATA — Sample visual annotation regions'
            : 'AI visual assessment — not a verified object-detection model.'}
        </span>
        <button
          type="button"
          onClick={() => setShowBoxes((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-400 whitespace-nowrap shrink-0"
        >
          {showBoxes ? (
            <>
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hide Regions ({boxDetections.length})</span>
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Show Regions ({boxDetections.length})</span>
            </>
          )}
        </button>
      </div>

      <div className="relative w-full bg-slate-950 aspect-video overflow-hidden">
        {imgFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-slate-400">
            <ImageOff className="h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-300">
              Preview unavailable for {altText}
            </p>
          </div>
        ) : (
          <img
            src={imageUrl}
            alt={altText}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain"
          />
        )}

        {showBoxes && !imgFailed && boxDetections.length > 0 && (
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-label="Approximate AI visual assessment regions"
          >
            {boxDetections.map((det) => {
              const b = det.boundingBox!;
              const x = Math.max(0, Math.min(1000, b.xMin));
              const y = Math.max(0, Math.min(1000, b.yMin));
              const w = Math.max(20, Math.min(1000 - x, b.xMax - x));
              const h = Math.max(20, Math.min(1000 - y, b.yMax - y));
              const isSelected = selectedDetectionId === det.detectionId;

              return (
                <g
                  key={det.detectionId}
                  className="pointer-events-auto cursor-pointer"
                  onClick={() => onSelectDetection?.(det.detectionId)}
                >
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={
                      isSelected
                        ? 'rgba(56, 189, 248, 0.18)'
                        : 'rgba(14, 165, 233, 0.08)'
                    }
                    stroke={isSelected ? '#38bdf8' : '#f59e0b'}
                    strokeWidth={isSelected ? 4 : 2.5}
                    strokeDasharray={isSelected ? undefined : '8 4'}
                  />
                  <rect
                    x={x}
                    y={Math.max(0, y - 34)}
                    width={Math.min(480, Math.max(160, det.objectClass.length * 11 + 64))}
                    height={32}
                    fill="#0f172a"
                    fillOpacity={0.9}
                  />
                  <text
                    x={x + 8}
                    y={Math.max(22, y - 12)}
                    fill="#f8fafc"
                    fontSize="20"
                    fontFamily="DM Sans, sans-serif"
                  >
                    {det.objectClass} ({Math.round(det.confidence * 100)}%)
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
}
