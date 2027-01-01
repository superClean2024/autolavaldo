import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  RefreshCw,
  ScanLine,
  Video,
  X,
} from 'lucide-react';
import {
  scanPlateFromFile,
  scanPlateFromVideo,
  type PlateScanResult,
} from '../../lib/plateOcr';
import { SPRING_LAYOUT, TRANSITION_FAST } from '../../lib/motion';
import { cn, normalizePlate } from '../../lib/utils';

interface PlateScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPlateConfirmed: (plate: string) => void;
}

export const PlateScannerModal: React.FC<PlateScannerModalProps> = ({
  isOpen,
  onClose,
  onPlateConfirmed,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [mode, setMode] = useState<'choose' | 'live' | 'result'>('choose');
  const [scanning, setScanning] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<PlateScanResult | null>(null);
  const [editedPlate, setEditedPlate] = useState('');

  const stopLiveCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetAll = useCallback(() => {
    stopLiveCamera();
    if (previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setMode('choose');
    setScanning(false);
    setProgressLabel('');
    setProgressPct(0);
    setErrorMsg(null);
    setPreviewUrl(null);
    setScanResult(null);
    setEditedPlate('');
  }, [previewUrl, stopLiveCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopLiveCamera();
    }
    return () => {
      stopLiveCamera();
    };
  }, [isOpen, stopLiveCamera]);

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setScanning(true);
    setProgressLabel('Preparando imagen…');
    setProgressPct(5);
    setMode('result');
    try {
      const { result, previewUrl: url } = await scanPlateFromFile(file, (label, pct) => {
        setProgressLabel(label);
        setProgressPct(Math.round(pct * 100));
      });
      setPreviewUrl(url);
      setScanResult(result);
      setEditedPlate(result.bestPlate ?? '');
      if (!result.bestPlate) {
        setErrorMsg(
          'No se detectó una placa clara automáticamente. Intenta acercarte más, con buena luz, o corrígela abajo manualmente.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la foto. Intenta nuevamente.'
      );
    } finally {
      setScanning(false);
    }
  };

  const startLiveCamera = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Tu navegador no permite cámara en vivo aquí. Usa el botón "Tomar foto".'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setMode('live');
      // Asignar stream después de renderizar el <video>
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setErrorMsg(
        'No se pudo abrir la cámara en vivo (revisa permisos). Puedes usar "Tomar foto" directamente.'
      );
    }
  };

  const captureLiveFrame = async () => {
    if (!videoRef.current || scanning) return;
    setErrorMsg(null);
    setScanning(true);
    setProgressLabel('Capturando recuadro…');
    setProgressPct(5);
    try {
      const { result, previewUrl: url } = await scanPlateFromVideo(
        videoRef.current,
        (label, pct) => {
          setProgressLabel(label);
          setProgressPct(Math.round(pct * 100));
        }
      );
      stopLiveCamera();
      setPreviewUrl(url);
      setScanResult(result);
      setEditedPlate(result.bestPlate ?? '');
      setMode('result');
      if (!result.bestPlate) {
        setErrorMsg(
          'No se distinguió la placa en la captura. Intenta centrarla mejor dentro del recuadro o edítala abajo.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al analizar la captura.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleConfirm = () => {
    const clean = normalizePlate(editedPlate);
    if (clean.length < 4) {
      setErrorMsg('Ingresa o confirma una placa válida (mínimo 4 caracteres).');
      return;
    }
    onPlateConfirmed(clean);
    resetAll();
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="plate-scanner-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={TRANSITION_FAST}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Escanear placa del vehículo"
        >
          <motion.div
            key="plate-scanner-sheet"
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={SPRING_LAYOUT}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-elevated overflow-hidden max-h-[92vh] flex flex-col"
          >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                Escanear Placa
              </h2>
              <p className="text-[11px] text-slate-500">
                Lee automáticamente placas de auto o moto
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            aria-label="Cerrar escáner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inputs ocultos para cámara nativa y galería */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFileSelected(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleFileSelected(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* MODO 1: ELEGIR FUENTE */}
          {mode === 'choose' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full p-4 rounded-2xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-700 hover:to-cyan-700 text-white shadow-sm flex items-center gap-3.5 text-left transition active:scale-[0.99]"
              >
                <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-sm">Tomar foto de la placa</p>
                  <p className="text-xs text-sky-100">
                    Recomendado en celular (mejor nitidez y enfoque)
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void startLiveCamera()}
                className="w-full p-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white shadow-sm flex items-center gap-3.5 text-left transition"
              >
                <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Video className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-sm">Escanear con cámara en vivo</p>
                  <p className="text-xs text-slate-300">
                    Alinea la placa dentro del recuadro guía
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center gap-3 text-left transition"
              >
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-xs sm:text-sm">Elegir foto de la galería</p>
                  <p className="text-[11px] text-slate-500">Sube una imagen existente</p>
                </div>
              </button>

              <p className="text-[11px] text-slate-400 text-center leading-relaxed pt-1">
                Tip: toma la foto de frente, sin reflejos y con buena luz. La lectura se procesa en tu dispositivo sin costo adicional.
              </p>
            </div>
          )}

          {/* MODO 2: CÁMARA EN VIVO */}
          {mode === 'live' && (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
                {/* Recuadro guía */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-[82%] h-[32%] rounded-xl border-2 border-amber-300 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] flex items-end justify-center pb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200 bg-slate-950/70 px-2 py-0.5 rounded">
                      Alinea la placa aquí
                    </span>
                  </div>
                </div>
                {scanning && (
                  <div className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center gap-2 text-white p-4 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-sky-400" />
                    <p className="text-xs font-bold">{progressLabel}</p>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopLiveCamera();
                    setMode('choose');
                  }}
                  className="px-4 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => void captureLiveFrame()}
                  className="flex-1 py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
                >
                  <Camera className="w-4 h-4" />
                  Capturar y leer placa
                </button>
              </div>
            </div>
          )}

          {/* MODO 3: RESULTADO / PROCESANDO */}
          {mode === 'result' && (
            <div className="space-y-4">
              {previewUrl && (
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 max-h-48 flex items-center justify-center">
                  <img
                    src={previewUrl}
                    alt="Foto capturada de la placa"
                    className="w-full max-h-48 object-contain"
                  />
                </div>
              )}

              {scanning ? (
                <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 space-y-2.5 text-center">
                  <div className="flex items-center justify-center gap-2 text-sky-800 font-bold text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{progressLabel || 'Analizando imagen…'}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-sky-100 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(8, progressPct)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="scanned-plate-input"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5"
                    >
                      Placa detectada (puedes corregirla)
                    </label>
                    <input
                      id="scanned-plate-input"
                      type="text"
                      value={editedPlate}
                      onChange={(e) => {
                        setEditedPlate(normalizePlate(e.target.value));
                        setErrorMsg(null);
                      }}
                      placeholder="Ej: ABC123"
                      maxLength={10}
                      className="w-full px-4 py-3 rounded-xl border-2 border-amber-400 bg-amber-50/70 focus:bg-white focus:border-sky-500 outline-none font-mono font-extrabold text-2xl tracking-[0.16em] text-center uppercase text-slate-950 transition"
                    />
                  </div>

                  {scanResult && scanResult.candidates.length > 1 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase text-slate-400">
                        Otras posibles lecturas
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {scanResult.candidates.map((cand) => (
                          <button
                            key={cand}
                            type="button"
                            onClick={() => {
                              setEditedPlate(cand);
                              setErrorMsg(null);
                            }}
                            className={cn(
                              'px-3 py-1.5 rounded-lg font-mono text-xs font-bold border transition',
                              editedPlate === cand
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                            )}
                          >
                            {cand}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => resetAll()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Reintentar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirm}
                      className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition"
                    >
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      Usar esta placa
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium leading-relaxed">
              {errorMsg}
            </div>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
