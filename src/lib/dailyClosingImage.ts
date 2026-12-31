import { formatCurrency, PAYMENT_LABELS } from './utils';
import type { CurrencyCode, PaymentMethod } from '../types';

export interface DailyClosingLoanByOperator {
  operatorName: string;
  count: number;
  totalAmount: number;
}

export interface DailyClosingPaymentRow {
  method: PaymentMethod;
  count: number;
  amount: number;
}

export interface DailyClosingData {
  businessName: string;
  tagline: string;
  dateStr: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "jueves, 31 de diciembre de 2026"
  generatedAtLabel: string;
  generatedBy: string;
  currencyCode: CurrencyCode;
  servicesCount: number;
  deliveredCount: number;
  inProgressCount: number;
  totalRevenue: number;
  payments: DailyClosingPaymentRow[];
  loansByOperator: DailyClosingLoanByOperator[];
  totalLoansAmount: number;
  totalLoansCount: number;
  cashReceived: number;
  netCashInBox: number;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
) {
  let output = text;
  if (ctx.measureText(output).width > maxWidth) {
    while (output.length > 1 && ctx.measureText(`${output}…`).width > maxWidth) {
      output = output.slice(0, -1);
    }
    output = `${output}…`;
  }
  ctx.fillText(output, x, y);
}

const PAYMENT_COLORS: Record<PaymentMethod, string> = {
  efectivo: '#10b981',
  transferencia: '#0284c7',
  tarjeta: '#6366f1',
};

/**
 * Genera una imagen JPG de alta calidad (1080px de ancho) con el resumen de Cierre del Día.
 */
export async function generateDailyClosingJPG(
  data: DailyClosingData
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
  const W = 1080;
  const PAD = 56;
  const INNER_W = W - PAD * 2;
  const loanRowsCount = Math.max(1, data.loansByOperator.length);

  // Calcular altura dinámica según cantidad de operadores con préstamos
  const headerH = 250;
  const kpiH = 190;
  const paymentSectionH = 290;
  const loansRowH = 62;
  const loansSectionH = 128 + loanRowsCount * loansRowH + 74;
  const netCashSectionH = 126;
  const footerH = 100;
  const gaps = 36 * 4;
  const H = headerH + kpiH + paymentSectionH + loansSectionH + netCashSectionH + footerH + gaps + 40;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo para generar el JPG.');

  // Fondo general
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, W, H);

  // 1. Header Navy
  ctx.fillStyle = '#0c1033';
  ctx.fillRect(0, 0, W, headerH);

  // Acento inferior cian en header
  const grad = ctx.createLinearGradient(0, headerH - 8, W, headerH - 8);
  grad.addColorStop(0, '#0284c7');
  grad.addColorStop(0.5, '#06b6d4');
  grad.addColorStop(1, '#38bdf8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, headerH - 8, W, 8);

  // Logo
  const logo = await loadImage('/logo-super-clean.jpg');
  const logoSize = 132;
  const logoX = PAD;
  const logoY = Math.round((headerH - 8 - logoSize) / 2);
  if (logo) {
    ctx.save();
    roundRect(ctx, logoX, logoY, logoSize, logoSize, 24);
    ctx.clip();
    ctx.drawImage(logo, logoX, logoY, logoSize, logoSize);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    roundRect(ctx, logoX, logoY, logoSize, logoSize, 24);
    ctx.stroke();
  }

  // Textos header
  const textX = logo ? logoX + logoSize + 34 : PAD;
  const textMaxW = W - textX - PAD;

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 21px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('REPORTE OFICIAL · CIERRE DEL DÍA', textX, 78);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px Inter, system-ui, -apple-system, sans-serif';
  drawTruncatedText(ctx, data.businessName, textX, 130, textMaxW);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 23px Inter, system-ui, -apple-system, sans-serif';
  const capitalizedDate =
    data.dateLabel.charAt(0).toUpperCase() + data.dateLabel.slice(1);
  drawTruncatedText(ctx, capitalizedDate, textX, 174, textMaxW);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 18px Inter, system-ui, -apple-system, sans-serif';
  drawTruncatedText(
    ctx,
    `Generado por: ${data.generatedBy}  ·  ${data.generatedAtLabel}`,
    textX,
    208,
    textMaxW
  );

  let y = headerH + 36;

  // 2. KPI Cards (Servicios atendidos & Dinero recibido)
  const cardGap = 24;
  const halfW = (INNER_W - cardGap) / 2;

  // Card 1: Dinero recibido
  const revGrad = ctx.createLinearGradient(PAD, y, PAD + halfW, y + kpiH);
  revGrad.addColorStop(0, '#0284c7');
  revGrad.addColorStop(1, '#0891b2');
  ctx.fillStyle = revGrad;
  roundRect(ctx, PAD, y, halfW, kpiH, 24);
  ctx.fill();

  ctx.fillStyle = 'rgba(224,242,254,0.95)';
  ctx.font = '700 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('DINERO RECIBIDO', PAD + 30, y + 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 46px Inter, system-ui, -apple-system, sans-serif';
  drawTruncatedText(
    ctx,
    formatCurrency(data.totalRevenue, data.currencyCode),
    PAD + 30,
    y + 114,
    halfW - 60
  );

  ctx.fillStyle = 'rgba(224,242,254,0.9)';
  ctx.font = '500 19px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('Total cobrado en el día', PAD + 30, y + 156);

  // Card 2: Servicios atendidos
  const card2X = PAD + halfW + cardGap;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, card2X, y, halfW, kpiH, 24);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  roundRect(ctx, card2X, y, halfW, kpiH, 24);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '700 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('SERVICIOS ATENDIDOS', card2X + 30, y + 48);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 54px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(String(data.servicesCount), card2X + 30, y + 116);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 19px Inter, system-ui, -apple-system, sans-serif';
  const statusSub =
    data.inProgressCount > 0
      ? `${data.deliveredCount} entregados · ${data.inProgressCount} en proceso`
      : `${data.deliveredCount} orden${data.deliveredCount === 1 ? '' : 'es'} entregada${data.deliveredCount === 1 ? '' : 's'}`;
  drawTruncatedText(ctx, statusSub, card2X + 30, y + 156, halfW - 60);

  y += kpiH + 32;

  // 3. Medios de pago utilizados
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, PAD, y, INNER_W, paymentSectionH, 24);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  roundRect(ctx, PAD, y, INNER_W, paymentSectionH, 24);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 24px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('Medios de Pago Utilizados', PAD + 32, y + 52);

  let py = y + 92;
  const barW = INNER_W - 64;
  data.payments.forEach((row) => {
    const pct = data.totalRevenue > 0 ? Math.round((row.amount / data.totalRevenue) * 100) : 0;
    const color = PAYMENT_COLORS[row.method];

    // Dot
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(PAD + 40, py - 7, 8, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 21px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${PAYMENT_LABELS[row.method]} (${row.count})`,
      PAD + 60,
      py
    );

    // Amount + %
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 22px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${formatCurrency(row.amount, data.currencyCode)}  ·  ${pct}%`,
      W - PAD - 32,
      py
    );
    ctx.textAlign = 'left';

    // Track
    const trackY = py + 12;
    ctx.fillStyle = '#f1f5f9';
    roundRect(ctx, PAD + 32, trackY, barW, 14, 7);
    ctx.fill();

    // Fill
    if (pct > 0) {
      ctx.fillStyle = color;
      roundRect(ctx, PAD + 32, trackY, Math.max(18, (barW * pct) / 100), 14, 7);
      ctx.fill();
    }

    py += 64;
  });

  y += paymentSectionH + 32;

  // 4. Préstamos del día por operador
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, PAD, y, INNER_W, loansSectionH, 24);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  roundRect(ctx, PAD, y, INNER_W, loansSectionH, 24);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 24px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('Préstamos del Día por Operador', PAD + 32, y + 52);

  // Header de mini-tabla
  ctx.fillStyle = '#f8fafc';
  roundRect(ctx, PAD + 28, y + 72, INNER_W - 56, 42, 10);
  ctx.fill();
  ctx.fillStyle = '#64748b';
  ctx.font = '700 17px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('OPERADOR', PAD + 48, y + 100);
  ctx.textAlign = 'right';
  ctx.fillText('TOTAL PRESTADO', W - PAD - 48, y + 100);
  ctx.textAlign = 'left';

  let ly = y + 114;
  if (data.loansByOperator.length === 0) {
    ctx.fillStyle = '#10b981';
    ctx.font = '600 21px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('Sin préstamos registrados en este día.', PAD + 48, ly + 42);
    ly += loansRowH;
  } else {
    data.loansByOperator.forEach((opRow, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(PAD + 36, ly);
        ctx.lineTo(W - PAD - 36, ly);
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
      drawTruncatedText(
        ctx,
        `${opRow.operatorName}  (${opRow.count} prést.)`,
        PAD + 48,
        ly + 40,
        INNER_W - 340
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#b45309';
      ctx.font = '800 23px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(
        formatCurrency(opRow.totalAmount, data.currencyCode),
        W - PAD - 48,
        ly + 40
      );
      ctx.textAlign = 'left';
      ly += loansRowH;
    });
  }

  // Fila total de préstamos
  ctx.fillStyle = '#fffbeb';
  roundRect(ctx, PAD + 28, ly + 8, INNER_W - 56, 52, 12);
  ctx.fill();
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.5;
  roundRect(ctx, PAD + 28, ly + 8, INNER_W - 56, 52, 12);
  ctx.stroke();

  ctx.fillStyle = '#92400e';
  ctx.font = '800 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(`TOTAL PRÉSTAMOS DEL DÍA (${data.totalLoansCount})`, PAD + 48, ly + 42);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#78350f';
  ctx.font = '800 24px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(
    formatCurrency(data.totalLoansAmount, data.currencyCode),
    W - PAD - 48,
    ly + 42
  );
  ctx.textAlign = 'left';

  y += loansSectionH + 32;

  // 5. Efectivo neto en caja
  ctx.fillStyle = '#0f172a';
  roundRect(ctx, PAD, y, INNER_W, netCashSectionH, 24);
  ctx.fill();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('EFECTIVO NETO EN CAJA', PAD + 34, y + 48);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 19px Inter, system-ui, -apple-system, sans-serif';
  drawTruncatedText(
    ctx,
    `Efectivo (${formatCurrency(data.cashReceived, data.currencyCode)})  −  Préstamos (${formatCurrency(data.totalLoansAmount, data.currencyCode)})`,
    PAD + 34,
    y + 88,
    INNER_W - 360
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = data.netCashInBox < 0 ? '#fb7185' : '#34d399';
  ctx.font = '800 42px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(
    formatCurrency(data.netCashInBox, data.currencyCode),
    W - PAD - 34,
    y + 80
  );
  ctx.textAlign = 'left';

  y += netCashSectionH + 34;

  // Footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 18px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${data.businessName}  ·  ${data.tagline}  ·  Resumen sin detalle de servicios`,
    W / 2,
    y + 22
  );
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Error al exportar la imagen JPG.'))),
      'image/jpeg',
      0.92
    );
  });

  const filename = `cierre_dia_${data.dateStr}.jpg`;
  return { blob, dataUrl, filename };
}

export function buildClosingWhatsAppText(data: DailyClosingData): string {
  const payLines = data.payments
    .map(
      (p) =>
        `• ${PAYMENT_LABELS[p.method]} (${p.count}): ${formatCurrency(p.amount, data.currencyCode)}`
    )
    .join('\n');

  const loanLines =
    data.loansByOperator.length > 0
      ? data.loansByOperator
          .map(
            (l) =>
              `• ${l.operatorName} (${l.count}): ${formatCurrency(l.totalAmount, data.currencyCode)}`
          )
          .join('\n')
      : '• Sin préstamos registrados hoy';

  return (
    `*CIERRE DEL DÍA — ${data.businessName}*\n` +
    `📅 ${data.dateLabel}\n` +
    `👤 Generado por: ${data.generatedBy}\n\n` +
    `🚗 *Servicios atendidos:* ${data.servicesCount}\n` +
    `💰 *Dinero recibido:* ${formatCurrency(data.totalRevenue, data.currencyCode)}\n\n` +
    `*Medios de pago:*\n${payLines}\n\n` +
    `*Préstamos del día por operador:*\n${loanLines}\n` +
    `Total préstamos: ${formatCurrency(data.totalLoansAmount, data.currencyCode)}\n\n` +
    `💵 *Efectivo neto en caja:* ${formatCurrency(data.netCashInBox, data.currencyCode)}`
  );
}
