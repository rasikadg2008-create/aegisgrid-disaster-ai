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
    <div className="rounded-lg border border-slate-300 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
        <span className="font-medium">
          {isSimulated
            ? 'Sample data — illustrative annotation regions (not a live verification).'
            : 'Approximate visual regions highlighted by assessment — requires human verification.'}
        </span>
        <button
          type="button"
          onClick={() => setShowBoxes((v) => !v)}
          className="min-h-[34px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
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

      <div className="relative w-full bg-slate-100 aspect-video overflow-hidden">
        {imgFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-slate-600">
            <ImageOff className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">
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
            aria-label="Approximate visual assessment regions"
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
                        ? 'rgba(29, 78, 216, 0.16)'
                        : 'rgba(217, 119, 6, 0.10)'
                    }
                    stroke={isSelected ? '#1d4ed8' : '#d97706'}
                    strokeWidth={isSelected ? 4 : 2.5}
                    strokeDasharray={isSelected ? undefined : '8 4'}
                  />
                  <rect
                    x={x}
                    y={Math.max(0, y - 34)}
                    width={Math.min(480, Math.max(160, det.objectClass.length * 11 + 64))}
                    height={32}
                    fill="#0f2744"
                    fillOpacity={0.92}
                  />
                  <text
                    x={x + 8}
                    y={Math.max(22, y - 12)}
                    fill="#ffffff"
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
