import type { ParkingReceiptSnapshot } from '@/types/parking-receipt.type';

const WIDTH = 720;
const MARGIN = 56;
const INK = '#111111';
const MUTED = '#6b7280';
const RULE = '#d4d4d4';
const money = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

type Op =
  | { kind: 'text'; text: string; font: string; color: string; align: 'left' | 'center' | 'right'; x: number; y: number }
  | { kind: 'rule'; y: number; dashed: boolean; from: number; to: number }
  | { kind: 'box'; x: number; y: number; width: number; height: number; radius: number; lineWidth: number };

function dateTime(day: string | null, time: string | null) {
  if (!day) return '—';
  return `${day.split('-').reverse().join('/')} · ${time?.slice(0, 5) ?? ''}`.trim();
}

function stayLength(receipt: ParkingReceiptSnapshot) {
  if (!receipt.entryDay || !receipt.entryTime || !receipt.departureDay || !receipt.departureTime) return null;
  const minutes = Math.round(
    (new Date(`${receipt.departureDay}T${receipt.departureTime}`).getTime() -
      new Date(`${receipt.entryDay}T${receipt.entryTime}`).getTime()) / 60000,
  );
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/** Dibuja solo los datos públicos del comprobante, sin capturar botones ni la página. */
export async function receiptImage(receipt: ParkingReceiptSnapshot): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo generar la imagen.');

  const ops: Op[] = [];
  const inner = WIDTH - MARGIN * 2;
  let y = MARGIN;

  // Corta primero por palabra y, si una sola palabra no entra, por carácter: así tolera tanto
  // nombres largos con espacios como patentes o textos pegados sin ningún separador.
  function wrap(text: string, font: string, maxWidth: number) {
    ctx!.font = font;
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx!.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
      let chunk = '';
      for (const char of word) {
        if (chunk && ctx!.measureText(chunk + char).width > maxWidth) { lines.push(chunk); chunk = ''; }
        chunk += char;
      }
      line = chunk;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  function paragraph(text: string, { font, color = INK, align = 'center' as const, size, gap = 0 }: { font: string; color?: string; align?: 'left' | 'center'; size: number; gap?: number }) {
    y += gap;
    for (const line of wrap(text, font, inner)) {
      ops.push({ kind: 'text', text: line, font, color, align, x: align === 'center' ? WIDTH / 2 : MARGIN, y });
      y += size * 1.3;
    }
  }

  function rule({ dashed = true, gap = 22 }: { dashed?: boolean; gap?: number } = {}) {
    y += gap;
    ops.push({ kind: 'rule', y, dashed, from: MARGIN, to: WIDTH - MARGIN });
    y += gap;
  }

  function row(label: string, value: string) {
    const labelFont = '22px Arial';
    const valueFont = 'bold 26px Arial';
    ops.push({ kind: 'text', text: label, font: labelFont, color: MUTED, align: 'left', x: MARGIN, y: y + 4 });
    ops.push({ kind: 'text', text: value, font: valueFont, color: INK, align: 'right', x: WIDTH - MARGIN, y });
    y += 38;
    ops.push({ kind: 'rule', y, dashed: true, from: MARGIN, to: WIDTH - MARGIN });
    y += 16;
  }

  const exit = receipt.kind === 'EXIT';
  const stay = stayLength(receipt);

  // Sello de entrada o salida.
  const badge = exit ? 'S A L I D A' : 'E N T R A D A';
  const badgeFont = 'bold 20px Arial';
  ctx.font = badgeFont;
  const badgeWidth = ctx.measureText(badge).width + 44;
  ops.push({ kind: 'box', x: (WIDTH - badgeWidth) / 2, y, width: badgeWidth, height: 44, radius: 22, lineWidth: 2 });
  ops.push({ kind: 'text', text: badge, font: badgeFont, color: INK, align: 'center', x: WIDTH / 2, y: y + 13 });
  y += 64;

  paragraph(receipt.parkingName, { font: 'bold 40px Arial', size: 40 });
  if (receipt.address) paragraph(receipt.address, { font: '22px Arial', color: MUTED, size: 22, gap: 6 });
  // El teléfono de contacto de la empresa, para llamar sin buscarlo.
  if (receipt.contactPhone) paragraph(`Tel. ${receipt.contactPhone}`, { font: 'bold 22px Arial', size: 22, gap: 4 });

  rule();

  // Sin `paragraph`: su corte por palabras colapsa los espacios que dan el efecto de tracking.
  ops.push({ kind: 'text', text: 'V E H Í C U L O  /  T I C K E T', font: 'bold 18px Arial', color: MUTED, align: 'center', x: WIDTH / 2, y });
  y += 24 + 14;
  const plateFont = 'bold 46px "Courier New", monospace';
  const plateLines = wrap(receipt.plate, plateFont, inner - 48);
  const plateHeight = plateLines.length * 56 + 24;
  ops.push({ kind: 'box', x: MARGIN, y, width: inner, height: plateHeight, radius: 12, lineWidth: 3 });
  let plateY = y + 16;
  for (const line of plateLines) {
    ops.push({ kind: 'text', text: line, font: plateFont, color: INK, align: 'center', x: WIDTH / 2, y: plateY });
    plateY += 56;
  }
  y += plateHeight;
  if (receipt.vehicleType) paragraph(receipt.vehicleType.toUpperCase(), { font: 'bold 20px Arial', color: MUTED, size: 20, gap: 14 });

  y += 26;
  row('Entrada', dateTime(receipt.entryDay, receipt.entryTime));
  if (exit) row('Salida', dateTime(receipt.departureDay, receipt.departureTime));
  if (exit && stay) row('Permanencia', stay);

  if (exit) {
    y += 14;
    const boxTop = y;
    y += 22;
    ops.push({ kind: 'text', text: 'Tarifa de la estadía', font: '22px Arial', color: MUTED, align: 'left', x: MARGIN + 22, y: y + 4 });
    ops.push({ kind: 'text', text: money.format(receipt.total ?? 0), font: 'bold 26px Arial', color: INK, align: 'right', x: WIDTH - MARGIN - 22, y });
    y += 42;
    ops.push({ kind: 'rule', y, dashed: false, from: MARGIN + 22, to: WIDTH - MARGIN - 22 });
    y += 22;
    ops.push({ kind: 'text', text: 'TOTAL COBRADO', font: 'bold 20px Arial', color: INK, align: 'left', x: MARGIN + 22, y: y + 10 });
    ops.push({ kind: 'text', text: money.format(receipt.collected ?? 0), font: 'bold 36px Arial', color: INK, align: 'right', x: WIDTH - MARGIN - 22, y });
    y += 48;
    ops.push({ kind: 'text', text: 'Incluye anticipos y ajustes.', font: '18px Arial', color: MUTED, align: 'left', x: MARGIN + 22, y });
    y += 30;
    ops.push({ kind: 'box', x: MARGIN, y: boxTop, width: inner, height: y - boxTop, radius: 12, lineWidth: 1 });
  }

  rule();
  // Lo que escribió el administrador (el horario, por ejemplo), renglón por renglón; un renglón vacío
  // queda como un poco de aire.
  if (receipt.note) {
    for (const line of receipt.note.split('\n')) {
      if (line.trim()) paragraph(line, { font: '22px Arial', size: 22 });
      else y += 14;
    }
    y += 18;
  }
  paragraph('Conservá este comprobante.', { font: 'bold 22px Arial', size: 22 });
  paragraph('No válido como factura.', { font: '22px Arial', color: MUTED, size: 22, gap: 4 });

  canvas.width = WIDTH;
  canvas.height = Math.ceil(y + MARGIN);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';
  for (const op of ops) {
    if (op.kind === 'text') {
      ctx.font = op.font;
      ctx.fillStyle = op.color;
      ctx.textAlign = op.align;
      ctx.fillText(op.text, op.x, op.y);
      continue;
    }
    if (op.kind === 'rule') {
      ctx.strokeStyle = RULE;
      ctx.lineWidth = 1;
      ctx.setLineDash(op.dashed ? [5, 5] : []);
      ctx.beginPath();
      ctx.moveTo(op.from, op.y + 0.5);
      ctx.lineTo(op.to, op.y + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    ctx.strokeStyle = op.lineWidth >= 2 ? INK : RULE;
    ctx.lineWidth = op.lineWidth;
    ctx.beginPath();
    ctx.roundRect(op.x, op.y, op.width, op.height, op.radius);
    ctx.stroke();
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('No se pudo generar la imagen.'))), 'image/png'),
  );
}

export async function receiptPdf(png: Blob): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const image = await document.embedPng(await png.arrayBuffer());
  const width = 288;
  const height = image.height * width / image.width;
  const page = document.addPage([width, height]);
  page.drawImage(image, { x: 0, y: 0, width, height });
  return new Blob([new Uint8Array(await document.save())], { type: 'application/pdf' });
}

export function receiptFileName(receipt: ParkingReceiptSnapshot) {
  const plate = receipt.plate.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 30) || 'vehiculo';
  return `comprobante-${receipt.kind === 'ENTRY' ? 'entrada' : 'salida'}-${plate}-${receipt.entryDay ?? 'estadia'}`;
}
