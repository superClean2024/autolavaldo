import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  CarFront,
  CreditCard,
  Download,
  FileImage,
  HandCoins,
  MessageCircle,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildClosingWhatsAppText,
  generateDailyClosingJPG,
  type DailyClosingData,
} from '../../lib/dailyClosingImage';
import { cn, formatCurrency, PAYMENT_LABELS, toLocalDateInputValue } from '../../lib/utils';
import type { PaymentMethod } from '../../types';
import { AnimatedCurrency, AnimatedInteger } from '../ui/AnimatedNumber';

const PAYMENT_ICONS: Record<PaymentMethod, React.ComponentType<{ className?: string }>> = {
  efectivo: Banknote,
  transferencia: Smartphone,
  tarjeta: CreditCard,
};

export const DailyClosingView: React.FC = () => {
  const { db, currentUser, notify } = useApp();
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateInputValue(new Date()));
  const [generating, setGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<{
    blob: Blob;
    dataUrl: string;
    filename: string;
    dateStr: string;
  } | null>(null);

  const closingData = useMemo<DailyClosingData>(() => {
    const ordersOfDay = db.orders.filter(
      (order) => toLocalDateInputValue(new Date(order.createdAt)) === selectedDate
    );
    const loansOfDay = db.loans.filter(
      (loan) => toLocalDateInputValue(new Date(loan.date)) === selectedDate
    );

    const methods: PaymentMethod[] = ['efectivo', 'transferencia', 'tarjeta'];
    const payments = methods.map((method) => {
      const matching = ordersOfDay.filter((o) => o.paymentMethod === method);
      return {
        method,
        count: matching.length,
        amount: matching.reduce((sum, o) => sum + o.total, 0),
      };
    });

    const loansMap = new Map<string, { operatorName: string; count: number; totalAmount: number }>();
    loansOfDay.forEach((loan) => {
      const current = loansMap.get(loan.operatorId) ?? {
        operatorName: loan.operatorName,
        count: 0,
        totalAmount: 0,
      };
      current.count += 1;
      current.totalAmount += loan.amount;
      loansMap.set(loan.operatorId, current);
    });

    const loansByOperator = Array.from(loansMap.values()).sort(
      (a, b) => b.totalAmount - a.totalAmount
    );

    const totalRevenue = ordersOfDay.reduce((sum, o) => sum + o.total, 0);
    const totalLoansAmount = loansOfDay.reduce((sum, l) => sum + l.amount, 0);
    const cashReceived = payments.find((p) => p.method === 'efectivo')?.amount ?? 0;
    const deliveredCount = ordersOfDay.filter((o) => o.status === 'entregado').length;
    const inProgressCount = ordersOfDay.length - deliveredCount;

    const [y, m, d] = selectedDate.split('-').map(Number);
    const parsedDate = new Date(y, (m || 1) - 1, d || 1);
    const dateLabel = new Intl.DateTimeFormat('es-CO', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(parsedDate);

    const generatedAtLabel = new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    return {
      businessName: db.settings.businessName,
      tagline: db.settings.tagline,
      dateStr: selectedDate,
      dateLabel,
      generatedAtLabel,
      generatedBy: currentUser?.name ?? 'Operador',
      currencyCode: db.settings.currencyCode,
      servicesCount: ordersOfDay.length,
      deliveredCount,
      inProgressCount,
      totalRevenue,
      payments,
      loansByOperator,
      totalLoansAmount,
      totalLoansCount: loansOfDay.length,
      cashReceived,
      netCashInBox: cashReceived - totalLoansAmount,
    };
  }, [db.orders, db.loans, db.settings, selectedDate, currentUser?.name]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const result = await generateDailyClosingJPG(closingData);
      setGeneratedImage({ ...result, dateStr: selectedDate });
      notify(
        'Cierre del día generado',
        `Imagen ${result.filename} lista para descargar o compartir por WhatsApp.`,
        'success'
      );
    } catch (err) {
      notify(
        'Error al generar JPG',
        err instanceof Error ? err.message : 'Intenta nuevamente.',
        'error'
      );
    } finally {
      setGenerating(false);
    }
  };

  const downloadImage = (img: { dataUrl: string; filename: string }) => {
    const link = document.createElement('a');
    link.href = img.dataUrl;
    link.download = img.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownload = () => {
    if (!generatedImage) return;
    downloadImage(generatedImage);
    notify('JPG descargado', generatedImage.filename, 'info');
  };

  const handleShareWhatsApp = async () => {
    setGenerating(true);
    try {
      // Asegurar que la imagen corresponde a los datos y fecha actuales
      const img =
        generatedImage && generatedImage.dateStr === selectedDate
          ? generatedImage
          : { ...(await generateDailyClosingJPG(closingData)), dateStr: selectedDate };
      setGeneratedImage(img);

      const message = buildClosingWhatsAppText(closingData);
      const jpgFile = new File([img.blob], img.filename, { type: 'image/jpeg' });

      // En celulares con soporte de Web Share API (archivos), adjunta el JPG directamente a WhatsApp
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [jpgFile] })) {
        await nav.share({
          files: [jpgFile],
          title: `Cierre del día ${closingData.dateStr}`,
          text: message,
        });
        return;
      }

      // En PC / navegadores sin envío directo de archivo: descarga el JPG y abre WhatsApp con el resumen
      downloadImage(img);
      window.open(
        `https://wa.me/?text=${encodeURIComponent(message)}`,
        '_blank',
        'noopener,noreferrer'
      );
      notify(
        'JPG descargado + WhatsApp abierto',
        'Adjunta la imagen descargada en el chat de WhatsApp.',
        'info'
      );
    } catch (err) {
      // Si el usuario cancela el menú nativo de compartir no mostrar error
      if (err instanceof DOMException && err.name === 'AbortError') return;
      notify(
        'No se pudo compartir',
        err instanceof Error ? err.message : 'Descarga el JPG y compártelo manualmente.',
        'warning'
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Toolbar: Fecha + Botón Generar Cierre */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0c1033] text-white flex items-center justify-center shrink-0">
            <FileImage className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Generar Cierre del Día</h2>
            <p className="text-xs text-slate-500">
              Resumen diario en imagen JPG listo para enviar por WhatsApp (sin detalle de servicios)
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50/70">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setGeneratedImage(null);
              }}
              aria-label="Fecha del cierre"
              className="bg-transparent text-xs font-bold text-slate-800 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-700 hover:to-cyan-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition shrink-0"
          >
            <FileImage className="w-4 h-4" />
            {generating ? 'Generando JPG...' : 'Ejecutar cierre del día'}
          </button>
        </div>
      </section>

      {/* Preview Cards (Resumen en pantalla) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-gradient-to-br from-sky-600 to-cyan-600 text-white rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-sky-100 text-xs font-semibold">
            <span>Dinero recibido</span>
            <Wallet className="w-4 h-4" />
          </div>
          <p className="text-2xl font-extrabold mt-2 tabular-nums">
            <AnimatedCurrency value={closingData.totalRevenue} currencyCode={closingData.currencyCode} />
          </p>
          <p className="text-[11px] text-sky-100 mt-1">Total del día seleccionado</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Servicios atendidos</span>
            <CarFront className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
            <AnimatedInteger value={closingData.servicesCount} />
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {closingData.deliveredCount} entregados
            {closingData.inProgressCount > 0 ? ` · ${closingData.inProgressCount} en proceso` : ''}
          </p>
        </div>

        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 shadow-card">
          <div className="flex items-center justify-between text-amber-800 text-xs font-semibold">
            <span>Préstamos del día</span>
            <HandCoins className="w-4 h-4" />
          </div>
          <p className="text-2xl font-extrabold text-amber-950 mt-2 tabular-nums">
            <AnimatedCurrency value={closingData.totalLoansAmount} currencyCode={closingData.currencyCode} />
          </p>
          <p className="text-[11px] text-amber-800/80 mt-1">
            Efectivo neto en caja: {formatCurrency(closingData.netCashInBox, closingData.currencyCode)}
          </p>
        </div>
      </div>

      {/* Medios de pago + Préstamos por operador */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Medios de pago utilizados</h3>
          <div className="space-y-2.5">
            {closingData.payments.map((row) => {
              const Icon = PAYMENT_ICONS[row.method];
              const pct =
                closingData.totalRevenue > 0
                  ? Math.round((row.amount / closingData.totalRevenue) * 100)
                  : 0;
              return (
                <div
                  key={row.method}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">{PAYMENT_LABELS[row.method]}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.count} orden{row.count === 1 ? '' : 'es'} · {pct}%
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatCurrency(row.amount, closingData.currencyCode)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Préstamos del día por operador</h3>
          {closingData.loansByOperator.length === 0 ? (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-4">
              Sin préstamos registrados en esta fecha.
            </p>
          ) : (
            <div className="space-y-2">
              {closingData.loansByOperator.map((opRow) => (
                <div
                  key={opRow.operatorName}
                  className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">{opRow.operatorName}</p>
                    <p className="text-[11px] text-amber-800">
                      {opRow.count} préstamo{opRow.count === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span className="text-sm font-extrabold text-amber-950 tabular-nums">
                    {formatCurrency(opRow.totalAmount, closingData.currencyCode)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Generated JPG Preview & Actions */}
      {generatedImage && (
        <section className="bg-white rounded-2xl border border-sky-200 shadow-card p-5 space-y-4 animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Reporte JPG generado ({generatedImage.filename})
              </h3>
              <p className="text-xs text-slate-500">
                Listo para descargar o compartir directamente por WhatsApp
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition"
              >
                <Download className="w-4 h-4" />
                Descargar JPG
              </button>
              <button
                type="button"
                onClick={() => void handleShareWhatsApp()}
                disabled={generating}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] disabled:opacity-60 text-white text-xs font-bold shadow-sm transition"
              >
                <MessageCircle className="w-4 h-4 fill-white/20" />
                Compartir por WhatsApp
              </button>
            </div>
          </div>

          <div className="max-w-lg mx-auto rounded-2xl overflow-hidden border border-slate-200 shadow-elevated bg-slate-100">
            <img
              src={generatedImage.dataUrl}
              alt={`Cierre del día ${generatedImage.dateStr}`}
              className="w-full h-auto block"
            />
          </div>
          <p className={cn('text-[11px] text-slate-500 text-center')}>
            En celular se adjunta el archivo JPG directamente al menú de WhatsApp. En computador se descarga la imagen y se abre WhatsApp con el resumen listo para adjuntarla.
          </p>
        </section>
      )}
    </div>
  );
};
