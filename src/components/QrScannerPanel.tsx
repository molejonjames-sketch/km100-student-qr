import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  Flashlight,
  ImageUp,
  Keyboard,
  SwitchCamera,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ScanMethod } from '../types';

export interface ScanFeedback {
  type: 'present' | 'late' | 'duplicate' | 'error';
  title: string;
  subtitle: string;
  timestamp: string;
}

interface QrScannerPanelProps {
  disabled?: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onScanValue: (rawValue: string, method: ScanMethod) => Promise<void>;
  lastFeedback: ScanFeedback | null;
}

interface VideoDevice {
  deviceId: string;
  label: string;
}

function isLikelyFrontCamera(label: string, facing: 'environment' | 'user'): boolean {
  if (facing === 'user') return true;
  return /\b(front|user|facetime|selfie|integrated)\b/i.test(label);
}

export function QrScannerPanel({
  disabled = false,
  soundEnabled,
  onToggleSound,
  onScanValue,
  lastFeedback,
}: QrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodedRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const busyScanRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<VideoDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [submittingManual, setSubmittingManual] = useState(false);

  const activeDeviceLabel =
    devices.find((d) => d.deviceId === selectedDeviceId)?.label ?? '';
  const mirrorPreview = isLikelyFrontCamera(activeDeviceLabel, facingMode);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setDevices(cams);
    } catch {
      // Ignore enumerate failure
    }
  }, []);

  const handleDecodedPayload = useCallback(
    async (raw: string, method: ScanMethod) => {
      const now = Date.now();
      if (
        lastDecodedRef.current.value === raw &&
        now - lastDecodedRef.current.at < 2500
      ) {
        return;
      }
      if (busyScanRef.current) return;
      busyScanRef.current = true;
      lastDecodedRef.current = { value: raw, at: now };
      try {
        await onScanValue(raw, method);
      } finally {
        busyScanRef.current = false;
      }
    },
    [onScanValue]
  );

  const startCamera = useCallback(
    async (overrideDeviceId?: string, overrideFacing?: 'environment' | 'user') => {
      if (disabled) return;
      stopCamera();
      setCameraError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live camera API is unavailable in this browser context. Use Upload QR Image or Manual Student Code below.'
        );
        return;
      }

      const targetFacing = overrideFacing ?? facingMode;
      const targetDevice = overrideDeviceId ?? selectedDeviceId;

      const constraints: MediaStreamConstraints = {
        audio: false,
        video: targetDevice
          ? { deviceId: { exact: targetDevice }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      };

      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          await video.play();
        }

        const [track] = stream.getVideoTracks();
        if (track) {
          const settings = track.getSettings();
          if (settings.deviceId) {
            setSelectedDeviceId(settings.deviceId);
          }
          if (settings.facingMode === 'user' || settings.facingMode === 'environment') {
            setFacingMode(settings.facingMode);
          }
          const caps =
            typeof track.getCapabilities === 'function'
              ? (track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean })
              : null;
          setTorchSupported(Boolean(caps?.torch));
        }

        await refreshDevices();
        setCameraActive(true);
      } catch (err) {
        stopCamera();
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to access camera. Check permissions or use image upload / manual code.';
        setCameraError(msg);
      }
    },
    [disabled, facingMode, selectedDeviceId, refreshDevices, stopCamera]
  );

  // Frame scanning loop
  useEffect(() => {
    if (!cameraActive || disabled) return;

    let cancelled = false;
    const scanFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w > 0 && h > 0) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            // Draw unmirrored raw camera frame so QR geometry stays valid for jsQR
            ctx.drawImage(video, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            const code = jsQR(imageData.data, w, h, {
              inversionAttempts: 'dontInvert',
            });
            if (code?.data) {
              void handleDecodedPayload(code.data, 'qr');
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(scanFrame);
    };

    rafRef.current = requestAnimationFrame(scanFrame);
    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive, disabled, handleDecodedPayload]);

  // Stop camera on unmount or when session becomes disabled/finalized
  useEffect(() => {
    if (disabled) stopCamera();
    return () => stopCamera();
  }, [disabled, stopCamera]);

  const handleSwitchFacing = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    setSelectedDeviceId('');
    if (cameraActive) {
      void startCamera('', nextFacing);
    }
  };

  const handleSelectDevice = (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    const dev = devices.find((d) => d.deviceId === deviceId);
    const nextFacing = dev && isLikelyFrontCamera(dev.label, 'environment') ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (cameraActive) {
      void startCamera(deviceId, nextFacing);
    }
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (code?.data) {
          void handleDecodedPayload(code.data, 'qr');
        } else {
          void onScanValue('__UNREADABLE_QR_IMAGE__', 'qr');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || disabled) return;
    setSubmittingManual(true);
    try {
      await onScanValue(manualCode.trim(), 'manual_code');
      setManualCode('');
    } finally {
      setSubmittingManual(false);
    }
  };

  return (
    <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[var(--km-text)]">
            Student QR Check-In Scanner
          </h3>
          <p className="text-[11px] text-[var(--km-text-muted)]">
            {mirrorPreview
              ? 'Front camera preview mirrored · QR frame decoded unmirrored'
              : 'Rear / standard camera view (unmirrored)'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute scan sounds' : 'Enable scan sounds'}
            title={soundEnabled ? 'Mute scan sounds' : 'Enable scan sounds'}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-2.5 text-xs font-medium text-[var(--km-text)] hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          {cameraActive && torchSupported && (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                torchOn
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Flashlight className="h-3.5 w-3.5" />
              <span>{torchOn ? 'Torch On' : 'Torch'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={handleSwitchFacing}
            aria-label="Switch Front or Rear Camera"
            title="Switch Front / Rear Camera"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-2.5 text-xs font-medium text-[var(--km-text)] hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <SwitchCamera className="h-3.5 w-3.5" />
            <span>{facingMode === 'environment' ? 'Rear' : 'Front'}</span>
          </button>
        </div>
      </div>

      {/* Camera selector if multiple cameras */}
      {devices.length > 1 && (
        <select
          aria-label="Select camera device"
          value={selectedDeviceId}
          onChange={(e) => handleSelectDevice(e.target.value)}
          className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)]/60 px-2.5 py-1.5 text-base sm:text-xs text-[var(--km-text)]"
        >
          {devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      )}

      {/* Video Viewport */}
      <div className="relative aspect-[4/3] sm:aspect-video w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 flex items-center justify-center">
        <video
          ref={videoRef}
          muted
          playsInline
          className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'} ${
            mirrorPreview ? 'video-mirror' : ''
          }`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {cameraActive ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 sm:h-52 sm:w-52 rounded-2xl border-2 border-orange-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
          </div>
        ) : (
          <div className="p-6 text-center text-slate-300 space-y-3">
            <Camera className="mx-auto h-9 w-9 text-slate-400" />
            <p className="text-xs text-slate-300 max-w-xs mx-auto">
              {disabled
                ? 'This class session is finalized. Reopen it to resume live QR scanning.'
                : 'Start the camera to scan student QR badges automatically.'}
            </p>
            {!disabled && (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] px-4 py-2 text-xs font-bold text-white shadow-sm cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>Start Live QR Camera</span>
              </button>
            )}
          </div>
        )}

        {cameraActive && (
          <button
            type="button"
            onClick={stopCamera}
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900/85 hover:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white border border-white/15 cursor-pointer"
          >
            <CameraOff className="h-3.5 w-3.5" />
            <span>Stop Camera</span>
          </button>
        )}
      </div>

      {cameraError && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {cameraError}
        </div>
      )}

      {/* Visual Scan Feedback */}
      {lastFeedback && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            lastFeedback.type === 'present'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
              : lastFeedback.type === 'late'
              ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              : lastFeedback.type === 'duplicate'
              ? 'border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{lastFeedback.title}</span>
            <span className="font-mono text-[10px] opacity-80">{lastFeedback.timestamp}</span>
          </div>
          <p className="mt-0.5 text-[11px] opacity-90">{lastFeedback.subtitle}</p>
        </div>
      )}

      {/* Fallbacks: Manual Code & Image Upload */}
      <div className="space-y-2.5 pt-2.5 border-t border-[var(--km-border)]">
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Keyboard className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--km-text-muted)]" />
            <input
              type="text"
              aria-label="Manual student code or QR token"
              disabled={disabled}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Enter KM100-STU-001 or QR token"
              className="w-full h-10 rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] pl-9 pr-3 text-base sm:text-xs font-mono-tabular text-[var(--km-text)] placeholder-slate-500 dark:placeholder-slate-400 focus:border-[var(--km-primary)] focus:outline-none disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={disabled || submittingManual || !manualCode.trim()}
            className="h-10 shrink-0 rounded-lg bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] disabled:opacity-50 px-4 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            Check In
          </button>
        </form>

        <label
          className={`flex w-full h-10 items-center justify-center gap-2 rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-3 text-xs font-semibold text-[var(--km-text)] hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors ${
            disabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
          }`}
        >
          <ImageUp className="h-4 w-4 text-[var(--km-primary)] shrink-0" />
          <span>Snap / Upload QR Image</span>
          <input
            type="file"
            accept="image/*"
            disabled={disabled}
            onChange={handleImageUpload}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
}
