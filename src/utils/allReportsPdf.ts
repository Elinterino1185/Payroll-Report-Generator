import { jsPDF } from 'jspdf';
import { ComputedEmployeeSummary, SchoolSettings } from '../types/dtr';
import {
  compareByOldestEmpNo,
  MONTH_NAMES,
  resolvePayrollGroup,
} from './dtrEngine';
import { loadDepEdSealDataUrl } from './depedSeal';
import { isSafeRasterLogoDataUrl } from './logoImage';

type OfficialReportType = 'jhs_form7' | 'shs_form7' | 'jhs_mpwrs' | 'shs_mpwrs';

interface RichRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: [number, number, number];
}

// Folio sizes in points (1 in = 72 pt), matching Excel page setup exactly.
const MARGIN_PT = 0.2 * 72; // 14.4 pt (0.20 in)
const LANDSCAPE_W = 13 * 72; // 936 pt
const LANDSCAPE_H = 8.5 * 72; // 612 pt
const PORTRAIT_W = 8 * 72; // 576 pt
const PORTRAIT_H = 13 * 72; // 936 pt

const COLOR_BLACK: [number, number, number] = [0, 0, 0];
const COLOR_BLUE: [number, number, number] = [0, 51, 153]; // #003399
const COLOR_RED: [number, number, number] = [220, 38, 38]; // #DC2626
const COLOR_DARK_RED: [number, number, number] = [185, 28, 28]; // #B91C1C

const LINE_MEDIUM = 1.1;
const LINE_THIN = 0.45;

function formatNumber2(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatSchoolDisplayLine(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';
  const keepUpper = new Set(['NHS', 'SHS', 'ES', 'IS', 'MEM', 'CS']);
  return trimmed
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (keepUpper.has(upper)) return upper;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

function extractRegionFilipino(regionDivision: string): string {
  const match = (regionDivision || '').match(/\bREGION\s+([IVXLCDM]+|\d+)\b/i);
  if (match) return `Rehiyon ${match[1].toUpperCase()}`;
  return '';
}

function scaleWidths(raw: number[], targetTotal: number): number[] {
  const sum = raw.reduce((a, b) => a + b, 0);
  if (sum <= 0) return raw.map(() => targetTotal / Math.max(1, raw.length));
  return raw.map((w) => (w / sum) * targetTotal);
}

function setFontStyle(
  doc: jsPDF,
  family: 'helvetica' | 'times',
  bold = false,
  italic = false
): void {
  const style = bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal';
  doc.setFont(family, style);
}

function drawAlignedLines(
  doc: jsPDF,
  lines: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    family: 'helvetica' | 'times';
    size: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    color?: [number, number, number];
    hAlign?: 'left' | 'center' | 'right';
    vAlign?: 'top' | 'middle' | 'bottom';
    padX?: number;
    padY?: number;
    lineFactor?: number;
  }
): void {
  const safeLines = lines.length > 0 ? lines : [''];
  const padX = opts.padX ?? 2.5;
  const padY = opts.padY ?? 1.5;
  const lineH = opts.size * (opts.lineFactor ?? 1.18);
  const textBlockH = safeLines.length * lineH;
  const rgb = opts.color ?? COLOR_BLACK;

  setFontStyle(doc, opts.family, opts.bold, opts.italic);
  doc.setFontSize(opts.size);
  doc.setTextColor(rgb[0], rgb[1], rgb[2]);

  let startY: number;
  if (opts.vAlign === 'top') {
    startY = y + padY + opts.size * 0.85;
  } else if (opts.vAlign === 'bottom') {
    startY = y + h - padY - textBlockH + opts.size * 0.85;
  } else {
    startY = y + (h - textBlockH) / 2 + opts.size * 0.82;
  }

  for (let i = 0; i < safeLines.length; i++) {
    const line = safeLines[i];
    if (!line) continue;
    const baselineY = startY + i * lineH;
    const hAlign = opts.hAlign ?? 'center';
    let drawX = x + w / 2;
    if (hAlign === 'left') drawX = x + padX;
    else if (hAlign === 'right') drawX = x + w - padX;

    doc.text(line, drawX, baselineY, { align: hAlign });

    if (opts.underline) {
      const tw = doc.getTextWidth(line);
      let lineStart = drawX - tw / 2;
      if (hAlign === 'left') lineStart = drawX;
      else if (hAlign === 'right') lineStart = drawX - tw;
      doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
      doc.setLineWidth(0.5);
      doc.line(lineStart, baselineY + 1.2, lineStart + tw, baselineY + 1.2);
    }
  }
}

function wrapTextToWidth(
  doc: jsPDF,
  text: string,
  maxWidth: number,
  family: 'helvetica' | 'times',
  size: number,
  bold = false,
  italic = false
): string[] {
  const clean = String(text ?? '');
  if (!clean) return [''];
  setFontStyle(doc, family, bold, italic);
  doc.setFontSize(size);
  const effectiveW = Math.max(8, maxWidth);
  const paragraphs = clean.split('\n');
  const out: string[] = [];
  for (const p of paragraphs) {
    if (!p) {
      out.push('');
      continue;
    }
    const split = doc.splitTextToSize(p, effectiveW) as string[];
    out.push(...split);
  }
  return out.length > 0 ? out : [''];
}

/**
 * Draws word-wrapped mixed-style rich text inside a rectangle, preserving bold,
 * italic, underline, and color spans (used for MPWRS distribution & certifications).
 */
function drawRichParagraphs(
  doc: jsPDF,
  runs: RichRun[],
  x: number,
  y: number,
  maxWidth: number,
  family: 'helvetica' | 'times',
  size: number,
  lineFactor = 1.22
): number {
  interface Token {
    text: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    color?: [number, number, number];
    isNewline?: boolean;
    width: number;
  }

  const lineH = size * lineFactor;
  const tokens: Token[] = [];

  for (const run of runs) {
    const parts = run.text.split('\n');
    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      if (pIdx > 0) {
        tokens.push({ text: '', isNewline: true, width: 0 });
      }
      const segment = parts[pIdx];
      if (!segment) continue;
      setFontStyle(doc, family, run.bold, run.italic);
      doc.setFontSize(size);
      const chunks = segment.match(/\S+|\s+/g) || [];
      for (const chunk of chunks) {
        tokens.push({
          text: chunk,
          bold: run.bold,
          italic: run.italic,
          underline: run.underline,
          color: run.color,
          width: doc.getTextWidth(chunk),
        });
      }
    }
  }

  const lines: Token[][] = [[]];
  let currW = 0;
  for (const tok of tokens) {
    if (tok.isNewline) {
      lines.push([]);
      currW = 0;
      continue;
    }
    const isSpace = /^\s+$/.test(tok.text);
    const activeLine = lines[lines.length - 1];
    if (isSpace && activeLine.length === 0) continue;
    if (!isSpace && currW + tok.width > maxWidth && activeLine.length > 0) {
      // Trim trailing whitespace token on previous line
      while (activeLine.length > 0 && /^\s+$/.test(activeLine[activeLine.length - 1].text)) {
        activeLine.pop();
      }
      lines.push([tok]);
      currW = tok.width;
    } else {
      activeLine.push(tok);
      currW += tok.width;
    }
  }

  let baselineY = y + size * 0.85;
  for (const line of lines) {
    let cursorX = x;
    for (const tok of line) {
      if (/^\s+$/.test(tok.text)) {
        cursorX += tok.width;
        continue;
      }
      const rgb = tok.color ?? COLOR_BLACK;
      setFontStyle(doc, family, tok.bold, tok.italic);
      doc.setFontSize(size);
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text(tok.text, cursorX, baselineY);
      if (tok.underline) {
        doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
        doc.setLineWidth(0.45);
        doc.line(cursorX, baselineY + 1, cursorX + tok.width, baselineY + 1);
      }
      cursorX += tok.width;
    }
    baselineY += lineH;
  }

  return lines.length * lineH;
}

function drawRectBorder(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  lineWidth = LINE_THIN
): void {
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(lineWidth);
  doc.rect(x, y, w, h, 'S');
}

function colXPositions(widths: number[], startX: number): number[] {
  const xs: number[] = [];
  let acc = startX;
  for (const w of widths) {
    xs.push(acc);
    acc += w;
  }
  return xs;
}

function drawOfficialReportHeader(
  doc: jsPDF,
  reportType: OfficialReportType,
  settings: SchoolSettings,
  monthLabel: string,
  colWidths: number[],
  x0: number,
  y0: number,
  totalW: number
): number {
  const isJhs = reportType === 'jhs_form7' || reportType === 'jhs_mpwrs';
  const isForm7 = reportType === 'jhs_form7' || reportType === 'shs_form7';
  const hasNoCol = reportType === 'shs_form7';
  const xs = colXPositions(colWidths, x0);

  let y = y0;
  if (isForm7) {
    const titleLines = [
      'DEPARTMENT OF EDUCATION',
      settings.regionDivision || '',
      'Implementation of Programs for Basic Education',
      'Monthly Payroll Worksheet Report of Service',
    ];
    for (const line of titleLines) {
      if (line) {
        drawAlignedLines(doc, [line], x0, y, totalW, 13, {
          family: 'helvetica',
          size: 9.2,
          bold: true,
          hAlign: 'center',
          vAlign: 'middle',
        });
      }
      y += 13;
    }

    // "For the Month of" | underlined bold Month Year
    const leftW = colWidths.slice(0, 3).reduce((a, b) => a + b, 0);
    const midW = colWidths.slice(3, colWidths.length - 2).reduce((a, b) => a + b, 0);
    drawAlignedLines(doc, ['For the Month of'], x0, y, leftW, 17, {
      family: 'helvetica',
      size: 8.8,
      bold: true,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 1,
    });
    drawAlignedLines(doc, [monthLabel], x0 + leftW, y, midW, 17, {
      family: 'helvetica',
      size: 11,
      bold: true,
      underline: true,
      hAlign: 'center',
      vAlign: 'middle',
    });
    y += 22;

    // Station Code / Station
    const stationLabelColIdx = hasNoCol ? 1 : 0;
    const stationLblX = xs[stationLabelColIdx];
    const stationLblW = colWidths[stationLabelColIdx];
    drawAlignedLines(doc, [isJhs ? 'Station Code:' : 'Station:'], stationLblX, y, stationLblW, 14, {
      family: 'helvetica',
      size: 8.6,
      bold: true,
      underline: true,
      color: COLOR_BLUE,
      hAlign: 'center',
      vAlign: 'middle',
    });
    const stationValX = xs[stationLabelColIdx + 1];
    const stationValW = totalW - (stationValX - x0);
    const stationVal = isJhs
      ? `${settings.stationCode}   ${settings.schoolName}`.trim()
      : `${settings.schoolName}${settings.schoolName ? ' - SENIOR HIGH SCHOOL' : ''}`;
    drawAlignedLines(doc, [stationVal], stationValX, y, stationValW, 14, {
      family: 'helvetica',
      size: 9.2,
      bold: true,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 4,
    });
    y += 16;
  } else {
    drawAlignedLines(doc, ['DEPARTMENT OF EDUCATION (DepEd)'], x0, y, totalW, 13, {
      family: 'helvetica',
      size: 9.2,
      bold: true,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 1,
    });
    y += 13;
    if (settings.regionDivision) {
      drawAlignedLines(doc, [settings.regionDivision], x0, y, totalW, 13, {
        family: 'helvetica',
        size: 9.2,
        bold: true,
        hAlign: 'left',
        vAlign: 'middle',
        padX: 1,
      });
    }
    y += 13;
    drawAlignedLines(
      doc,
      [
        'Implementation of Programs for Basic Education - MONTHLY PAYROLL WORKSHEET AND REPORT OF SERVICE (MPWRS) SUMMARY',
      ],
      x0,
      y,
      totalW,
      13,
      {
        family: 'helvetica',
        size: 8.8,
        bold: true,
        hAlign: 'left',
        vAlign: 'middle',
        padX: 1,
      }
    );
    y += 13;

    const leftW = colWidths.slice(0, 8).reduce((a, b) => a + b, 0);
    const rightW = totalW - leftW;
    drawAlignedLines(doc, [`For the MONTH/YEAR OF: ${monthLabel}`], x0, y, leftW, 14, {
      family: 'helvetica',
      size: 8.8,
      bold: true,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 1,
    });
    const stationBase = (
      (settings.transmittalSchoolLabel || '')
        .replace(/\s+(NHS|SHS|ES|IS)\b.*$/i, '')
        .trim() ||
      (settings.schoolName || '')
        .replace(/\s+(NATIONAL\s+HIGH\s+SCHOOL|HIGH\s+SCHOOL|NHS|SHS)\b.*$/i, '')
        .trim() ||
      settings.schoolName ||
      ''
    ).toUpperCase();
    drawAlignedLines(
      doc,
      [`STATION: ${isJhs ? stationBase : stationBase ? `${stationBase} - SHS` : ''}`],
      x0 + leftW,
      y,
      rightW,
      14,
      {
        family: 'helvetica',
        size: 8.8,
        bold: true,
        hAlign: 'right',
        vAlign: 'middle',
        padX: 1,
      }
    );
    y += 14;
    drawAlignedLines(doc, [`Station CODE: ${settings.stationCode || ''}`], x0 + leftW, y, rightW, 13, {
      family: 'helvetica',
      size: 8.8,
      bold: true,
      color: COLOR_DARK_RED,
      hAlign: 'right',
      vAlign: 'middle',
      padX: 1,
    });
    y += 18;
  }

  return y;
}

function drawOfficialTableHeader(
  doc: jsPDF,
  reportType: OfficialReportType,
  colWidths: number[],
  x0: number,
  y: number,
  headerH: number
): number {
  const hasNoCol = reportType === 'shs_form7';
  const splitIdx = hasNoCol ? 7 : 6; // 0-based index of "A"/"T/U" column
  const xs = colXPositions(colWidths, x0);
  const headers = hasNoCol
    ? [
        'No.',
        'EMP. NUM.',
        'EMPLOYEE NAME',
        'POSITION\nTITLE',
        'STA\nTUS',
        'BASIC SALARY',
        'PERA/ACA',
        'ABSENCES/UNDERTIME INCLUSIVE\nDATES',
        '',
        'Dy/Hr/Mi',
        'CAUSE',
        'DIVISION\nACTION',
        'DEDUCTIONS',
        'REMARKS',
      ]
    : [
        'EMP. NUM.',
        'EMPLOYEE NAME',
        'POSITION\nTITLE',
        'STA\nTUS',
        'BASIC SALARY',
        'PERA/ACA',
        'ABSENCES/UNDERTIME INCLUSIVE\nDATES',
        '',
        'Dy/Hr/Mi',
        'CAUSE',
        'DIVISION\nACTION',
        'DEDUCTIONS',
        'REMARKS',
      ];

  for (let c = 0; c < headers.length; c++) {
    if (c === splitIdx + 1) continue;
    const cellW = c === splitIdx ? colWidths[c] + colWidths[c + 1] : colWidths[c];
    const cellX = xs[c];
    drawRectBorder(doc, cellX, y, cellW, headerH, LINE_THIN);
    const lines = wrapTextToWidth(doc, headers[c], cellW - 4, 'helvetica', 7.2, true);
    drawAlignedLines(doc, lines, cellX, y, cellW, headerH, {
      family: 'helvetica',
      size: 7.2,
      bold: true,
      color: COLOR_BLUE,
      hAlign: 'center',
      vAlign: 'middle',
      lineFactor: 1.15,
    });
  }

  return y + headerH;
}

interface MeasuredOfficialRow {
  summary: ComputedEmployeeSummary;
  idx: number;
  r0H: number;
  r1H: number;
  totalH: number;
  aLines: string[];
  tuLines: string[];
  nameLines: string[];
  posLines: string[];
  causeLines: string[];
  divLines: string[];
  remLines: string[];
  statusNoteLines: string[];
}

function measureOfficialRows(
  doc: jsPDF,
  reportType: OfficialReportType,
  list: ComputedEmployeeSummary[],
  colWidths: number[]
): MeasuredOfficialRow[] {
  const hasNoCol = reportType === 'shs_form7';
  const base = hasNoCol ? 1 : 0;
  const splitIdx = hasNoCol ? 7 : 6;
  const dedIdx = hasNoCol ? 12 : 11;
  const causeIdx = dedIdx - 2;
  const divIdx = dedIdx - 1;
  const remIdx = colWidths.length - 1;
  const fontSize = 7.3;
  const lineH = fontSize * 1.18;

  return list.map((s, idx) => {
    const statusNote = s.statusNote;
    const nameLines = wrapTextToWidth(doc, s.employee.name, colWidths[base + 1] - 5, 'helvetica', fontSize, true);
    const posLines = wrapTextToWidth(doc, s.employee.positionTitle, colWidths[base + 2] - 4, 'helvetica', fontSize);
    const aLines = wrapTextToWidth(doc, s.form7AbsenceDatesText, colWidths[splitIdx + 1] - 4, 'helvetica', fontSize);
    const tuLines = wrapTextToWidth(doc, s.form7TardinessDatesText, colWidths[splitIdx + 1] - 4, 'helvetica', fontSize);
    const remLines = wrapTextToWidth(doc, s.remarksText, colWidths[remIdx] - 4, 'helvetica', fontSize);

    let causeLines: string[] = [];
    let divLines: string[] = [];
    let statusNoteLines: string[] = [];

    if (statusNote?.mergeSpan === 'cause_div_ded') {
      const mergedW = colWidths[causeIdx] + colWidths[divIdx] + colWidths[dedIdx];
      statusNoteLines = wrapTextToWidth(doc, statusNote.text, mergedW - 5, 'helvetica', fontSize);
    } else if (statusNote) {
      causeLines = wrapTextToWidth(doc, s.reasonText, colWidths[causeIdx] - 4, 'helvetica', fontSize);
      const mergedW = colWidths[divIdx] + colWidths[dedIdx];
      statusNoteLines = wrapTextToWidth(doc, statusNote.text, mergedW - 5, 'helvetica', fontSize);
    } else {
      causeLines = wrapTextToWidth(doc, s.reasonText, colWidths[causeIdx] - 4, 'helvetica', fontSize);
      divLines = wrapTextToWidth(doc, s.divisionActionText, colWidths[divIdx] - 4, 'helvetica', fontSize);
    }

    const mergedMaxLines = Math.max(
      2,
      nameLines.length,
      posLines.length,
      causeLines.length,
      divLines.length,
      remLines.length,
      statusNoteLines.length
    );
    const minTotalH = mergedMaxLines * lineH + 5;
    const r0H = Math.max(13, aLines.length * lineH + 4, minTotalH / 2);
    const r1H = Math.max(13, tuLines.length * lineH + 4, minTotalH / 2);
    return {
      summary: s,
      idx,
      r0H,
      r1H,
      totalH: r0H + r1H,
      aLines,
      tuLines,
      nameLines,
      posLines,
      causeLines,
      divLines,
      remLines,
      statusNoteLines,
    };
  });
}

function drawOfficialRow(
  doc: jsPDF,
  reportType: OfficialReportType,
  row: MeasuredOfficialRow,
  colWidths: number[],
  x0: number,
  y: number
): void {
  const hasNoCol = reportType === 'shs_form7';
  const base = hasNoCol ? 1 : 0;
  const splitIdx = hasNoCol ? 7 : 6;
  const dedIdx = hasNoCol ? 12 : 11;
  const causeIdx = dedIdx - 2;
  const divIdx = dedIdx - 1;
  const xs = colXPositions(colWidths, x0);
  const s = row.summary;
  const statusNote = s.statusNote;
  const fontSize = 7.3;

  // Draw borders & content for merged columns (skip split sub-rows and merged status note spans)
  const cells: Array<{
    col: number;
    lines: string[];
    bold?: boolean;
    hAlign?: 'left' | 'center' | 'right';
  }> = [];

  if (hasNoCol) {
    cells.push({ col: 0, lines: [String(row.idx + 1)], hAlign: 'center' });
  }
  cells.push(
    { col: base + 0, lines: [s.employee.empNo || ''], hAlign: 'center' },
    { col: base + 1, lines: row.nameLines, bold: true, hAlign: 'left' },
    { col: base + 2, lines: row.posLines, hAlign: 'center' },
    { col: base + 3, lines: [s.employee.status || 'P'], hAlign: 'center' },
    { col: base + 4, lines: [formatNumber2(s.employee.basicMonthlySalary)], hAlign: 'right' },
    { col: base + 5, lines: [formatNumber2(s.employee.peraAca)], hAlign: 'right' },
    { col: splitIdx + 2, lines: [s.form7DyHrMi], hAlign: 'center' },
    { col: colWidths.length - 1, lines: row.remLines, hAlign: 'center' }
  );

  for (const cell of cells) {
    drawRectBorder(doc, xs[cell.col], y, colWidths[cell.col], row.totalH, LINE_THIN);
    drawAlignedLines(doc, cell.lines, xs[cell.col], y, colWidths[cell.col], row.totalH, {
      family: 'helvetica',
      size: fontSize,
      bold: cell.bold,
      hAlign: cell.hAlign,
      vAlign: 'middle',
      padX: cell.hAlign === 'left' || cell.hAlign === 'right' ? 3 : 2,
    });
  }

  // Split A / T/U sub-rows
  drawRectBorder(doc, xs[splitIdx], y, colWidths[splitIdx], row.r0H, LINE_THIN);
  drawAlignedLines(doc, ['A'], xs[splitIdx], y, colWidths[splitIdx], row.r0H, {
    family: 'helvetica',
    size: fontSize,
    italic: true,
    hAlign: 'center',
    vAlign: 'middle',
  });
  drawRectBorder(doc, xs[splitIdx + 1], y, colWidths[splitIdx + 1], row.r0H, LINE_THIN);
  drawAlignedLines(doc, row.aLines, xs[splitIdx + 1], y, colWidths[splitIdx + 1], row.r0H, {
    family: 'helvetica',
    size: fontSize,
    hAlign: 'center',
    vAlign: 'middle',
  });

  drawRectBorder(doc, xs[splitIdx], y + row.r0H, colWidths[splitIdx], row.r1H, LINE_THIN);
  drawAlignedLines(doc, ['T/U'], xs[splitIdx], y + row.r0H, colWidths[splitIdx], row.r1H, {
    family: 'helvetica',
    size: fontSize,
    italic: true,
    hAlign: 'center',
    vAlign: 'middle',
  });
  drawRectBorder(doc, xs[splitIdx + 1], y + row.r0H, colWidths[splitIdx + 1], row.r1H, LINE_THIN);
  drawAlignedLines(doc, row.tuLines, xs[splitIdx + 1], y + row.r0H, colWidths[splitIdx + 1], row.r1H, {
    family: 'helvetica',
    size: fontSize,
    hAlign: 'center',
    vAlign: 'middle',
  });

  // Cause / Division Action / Deductions (with optional merged statusNote)
  if (statusNote?.mergeSpan === 'cause_div_ded') {
    const mergedW = colWidths[causeIdx] + colWidths[divIdx] + colWidths[dedIdx];
    drawRectBorder(doc, xs[causeIdx], y, mergedW, row.totalH, LINE_THIN);
    drawAlignedLines(doc, row.statusNoteLines, xs[causeIdx], y, mergedW, row.totalH, {
      family: 'helvetica',
      size: fontSize,
      hAlign: 'center',
      vAlign: 'middle',
    });
  } else if (statusNote) {
    drawRectBorder(doc, xs[causeIdx], y, colWidths[causeIdx], row.totalH, LINE_THIN);
    drawAlignedLines(doc, row.causeLines, xs[causeIdx], y, colWidths[causeIdx], row.totalH, {
      family: 'helvetica',
      size: fontSize,
      hAlign: 'center',
      vAlign: 'middle',
    });
    const mergedW = colWidths[divIdx] + colWidths[dedIdx];
    drawRectBorder(doc, xs[divIdx], y, mergedW, row.totalH, LINE_THIN);
    drawAlignedLines(doc, row.statusNoteLines, xs[divIdx], y, mergedW, row.totalH, {
      family: 'helvetica',
      size: fontSize,
      hAlign: 'center',
      vAlign: 'middle',
    });
  } else {
    drawRectBorder(doc, xs[causeIdx], y, colWidths[causeIdx], row.totalH, LINE_THIN);
    drawAlignedLines(doc, row.causeLines, xs[causeIdx], y, colWidths[causeIdx], row.totalH, {
      family: 'helvetica',
      size: fontSize,
      hAlign: 'center',
      vAlign: 'middle',
    });
    drawRectBorder(doc, xs[divIdx], y, colWidths[divIdx], row.totalH, LINE_THIN);
    drawAlignedLines(doc, row.divLines, xs[divIdx], y, colWidths[divIdx], row.totalH, {
      family: 'helvetica',
      size: fontSize,
      hAlign: 'center',
      vAlign: 'middle',
    });
    drawRectBorder(doc, xs[dedIdx], y, colWidths[dedIdx], row.totalH, LINE_THIN);
    drawAlignedLines(doc, [s.form7DeductionsText], xs[dedIdx], y, colWidths[dedIdx], row.totalH, {
      family: 'helvetica',
      size: fontSize,
      hAlign: 'center',
      vAlign: 'middle',
    });
  }
}

function drawForm7Signatories(
  doc: jsPDF,
  reportType: OfficialReportType,
  settings: SchoolSettings,
  colWidths: number[],
  x0: number,
  y0: number
): void {
  const hasNoCol = reportType === 'shs_form7';
  const xs = colXPositions(colWidths, x0);
  const c1End = hasNoCol ? 4 : 3;
  const c2Start = c1End + 1;
  const c2End = hasNoCol ? 9 : 8;
  const c3Start = c2End;

  const x1 = xs[0];
  const w1 = colWidths.slice(0, c1End).reduce((a, b) => a + b, 0);
  const x2 = xs[c2Start];
  const w2 = colWidths.slice(c2Start, c2End).reduce((a, b) => a + b, 0);
  const x3 = xs[c3Start];
  const w3 = colWidths.slice(c3Start).reduce((a, b) => a + b, 0);

  let y = y0 + 16;
  drawAlignedLines(doc, ['Prepared by:'], x1, y, w1, 13, {
    family: 'helvetica',
    size: 8.2,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, ['CERTIFIED TRUE AND CORRECT:'], x2, y, w2, 13, {
    family: 'helvetica',
    size: 8.2,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, ['APPROVED BY:'], x3, y, w3, 13, {
    family: 'helvetica',
    size: 8.2,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  y += 14;

  const prepBody = wrapTextToWidth(
    doc,
    'I hereby certify that foregoing information is the true, correct and complete records of absences, undertimes, separation from service, transfers, etc., incurred by the above-listed personnel, based on / taken from the entries in the accompanying MPWRS.',
    w1 - 4,
    'helvetica',
    7.0
  );
  drawAlignedLines(doc, prepBody, x1, y, w1, 44, {
    family: 'helvetica',
    size: 7.0,
    hAlign: 'left',
    vAlign: 'top',
    padX: 1,
    lineFactor: 1.2,
  });

  const apprBody = wrapTextToWidth(
    doc,
    'I hereby certify that foregoing information is the true, correct and complete records of absences, undertimes, separation from service, transfers, etc., based on the review vis-à-vis, the corresponding MPWRS.',
    w3 - 4,
    'helvetica',
    7.0
  );
  drawAlignedLines(doc, apprBody, x3, y, w3, 44, {
    family: 'helvetica',
    size: 7.0,
    hAlign: 'left',
    vAlign: 'top',
    padX: 1,
    lineFactor: 1.2,
  });

  y += 66;
  drawAlignedLines(doc, [settings.preparedByName || ''], x1, y, w1, 13, {
    family: 'helvetica',
    size: 8.3,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, [settings.certifiedByName || ''], x2, y, w2, 13, {
    family: 'helvetica',
    size: 8.3,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, [settings.approvedByName || ''], x3, y, w3, 13, {
    family: 'helvetica',
    size: 8.3,
    bold: true,
    hAlign: 'center',
    vAlign: 'middle',
  });
  y += 12;

  drawAlignedLines(doc, [settings.preparedByTitle || ''], x1, y, w1, 12, {
    family: 'helvetica',
    size: 8.0,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, [settings.certifiedByTitle || ''], x2, y, w2, 12, {
    family: 'helvetica',
    size: 8.0,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, [settings.approvedByTitle || ''], x3, y, w3, 12, {
    family: 'helvetica',
    size: 8.0,
    italic: true,
    hAlign: 'center',
    vAlign: 'middle',
  });
}

function drawMpwrsCertification(
  doc: jsPDF,
  settings: SchoolSettings,
  monthLabel: string,
  colWidths: number[],
  x0: number,
  y0: number,
  totalW: number,
  employeeCount: number,
  pageCount: number
): void {
  const pageUnit = pageCount === 1 ? 'page' : 'pages';
  let y = y0 + 5;

  // Distribution note (exact rich text from Excel template)
  const distRuns: RichRun[] = [
    { text: 'To be prepared in ' },
    { text: '4 copies', bold: true, color: COLOR_RED },
    { text: ' and distributed: ' },
    { text: 'Original', bold: true, color: COLOR_RED },
    { text: ' - attached to Payroll/DV to be submitted to COA thru the Div. Accountant; ' },
    { text: 'Copy 2', bold: true, color: COLOR_RED },
    { text: ' - PSU File copy; ' },
    { text: 'Copy 3', bold: true, color: COLOR_RED },
    { text: ' - RPSU File; ' },
    { text: 'Copy 4', bold: true, color: COLOR_RED },
    { text: ' - HRMO File copy' },
  ];
  const distH = drawRichParagraphs(doc, distRuns, x0, y, totalW, 'helvetica', 6.8, 1.2);
  y += Math.max(12, distH) + 6;

  drawAlignedLines(
    doc,
    ['PROPOSED / RECOMMENDED CERTIFICATIONS IN THE MPWRS SUMMARY.'],
    x0,
    y,
    totalW,
    13,
    {
      family: 'helvetica',
      size: 7.8,
      bold: true,
      color: COLOR_RED,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 1,
    }
  );
  y += 14;

  const leftW = colWidths.slice(0, 8).reduce((a, b) => a + b, 0);
  const rightW = totalW - leftW;
  const topRightH = 92;
  const botRightH = 54;
  const totalBoxH = topRightH + botRightH;

  // Outer medium border & inner thin dividers
  drawRectBorder(doc, x0, y, totalW, totalBoxH, LINE_MEDIUM);
  doc.setLineWidth(LINE_THIN);
  doc.line(x0 + leftW, y, x0 + leftW, y + totalBoxH);
  doc.line(x0 + leftW, y + topRightH, x0 + totalW, y + topRightH);

  // Left box: School Head certification
  const leftRuns: RichRun[] = [
    { text: 'I hereby CERTIFY that the foregoing entries in this ' },
    { text: 'MPWRS-Summary', bold: true, underline: true, color: COLOR_RED },
    { text: ' consisting of ' },
    { text: String(pageCount), bold: true, underline: true },
    { text: ` ${pageUnit}, are the TRUE, CORRECT & COMPLETE records of ` },
    {
      text: 'service rendered, absences/leaves, undertimes, separation from the service, transfers of office, etc.,',
      bold: true,
      color: COLOR_RED,
    },
    { text: ' incurred by the above-listed employees totaling ' },
    { text: String(employeeCount), bold: true, underline: true },
    {
      text: `, for the month/year ${monthLabel.toUpperCase()}, based on the entries/information in the accompanying MPWRS, & original copies of Daily Time Records (DTRs) duly certified by them & verified by their immediate supervisor; said DTRs are systematically & securely filed / stored in this Office for a period of at least 10 years, & shall be made available to DepEd / Schools Division Office officials, COA Audit Team & other govt. oversight offices for verification/validation.\n\nFurther, I hereby hold myself responsible / accountable `,
    },
    { text: 'administratively and/or criminally,', bold: true, italic: true, color: COLOR_RED },
    {
      text: ' for any misrepresentation in this document as may be determined by the officials of the DepEd - Schools Division Office, the COA Audit Team, or any government oversight offices, that resulted or may result in the irregular, unnecessary, excessive, extravagant, or unconscionable public expenditures of government funds.',
    },
  ];
  drawRichParagraphs(doc, leftRuns, x0 + 6, y + 6, leftW - 12, 'helvetica', 6.4, 1.18);

  const leftSigLine = `${settings.certifiedByName || ''}      Date: _______________`;
  drawAlignedLines(
    doc,
    [leftSigLine, settings.certifiedByTitle || ''],
    x0 + 4,
    y + totalBoxH - 30,
    leftW - 8,
    26,
    {
      family: 'helvetica',
      size: 7.4,
      bold: true,
      hAlign: 'center',
      vAlign: 'bottom',
      lineFactor: 1.25,
    }
  );

  // Top-right box: HRMO certification
  const hrmoRuns: RichRun[] = [
    { text: 'I hereby certify that the foregoing information in the above MPWRS-SUMMARY, consisting of ' },
    { text: String(pageCount), bold: true, underline: true },
    { text: ` ${pageUnit} are the true, correct & complete records of ` },
    {
      text: 'service rendered, absences, undertimes, separation from the service, transfers of office, etc.,',
      bold: true,
      color: COLOR_RED,
    },
    {
      text: ' based on the review conducted hereof by the undersigned, and as certified herein by the District / School Head.',
    },
  ];
  drawRichParagraphs(doc, hrmoRuns, x0 + leftW + 6, y + 6, rightW - 12, 'helvetica', 6.4, 1.18);

  const hrmoNameLine = `Date: ________          ${settings.hrmoName || '______________________'}`;
  drawAlignedLines(
    doc,
    [hrmoNameLine, settings.hrmoTitle || ''],
    x0 + leftW + 4,
    y + topRightH - 28,
    rightW - 8,
    24,
    {
      family: 'helvetica',
      size: 7.0,
      bold: true,
      hAlign: 'center',
      vAlign: 'bottom',
      lineFactor: 1.22,
    }
  );

  // Bottom-right box: Approved by
  drawAlignedLines(
    doc,
    ['Approved, based on the herein certifications:'],
    x0 + leftW + 6,
    y + topRightH + 4,
    rightW - 12,
    12,
    {
      family: 'helvetica',
      size: 7.0,
      bold: true,
      hAlign: 'left',
      vAlign: 'top',
      padX: 1,
    }
  );
  const apprSigLine = `${settings.approvedByName || ''}        Date: ________`;
  drawAlignedLines(
    doc,
    [apprSigLine, settings.approvedByTitle || ''],
    x0 + leftW + 4,
    y + totalBoxH - 28,
    rightW - 8,
    24,
    {
      family: 'helvetica',
      size: 7.0,
      bold: true,
      hAlign: 'center',
      vAlign: 'bottom',
      lineFactor: 1.22,
    }
  );
}

function appendOfficialReportPages(
  doc: jsPDF,
  isFirstPage: boolean,
  reportType: OfficialReportType,
  list: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  monthLabel: string
): void {
  const isForm7 = reportType === 'jhs_form7' || reportType === 'shs_form7';
  const hasNoCol = reportType === 'shs_form7';
  const rawWidths = hasNoCol
    ? [5, 11, 25, 18, 6.5, 13, 10, 4.8, 25, 10, 18, 17, 13, 18]
    : [11, 26, 18, 6.5, 13, 10, 4.8, 25, 10, 18, 17, 13, 18];

  const printableW = LANDSCAPE_W - MARGIN_PT * 2;
  const maxY = LANDSCAPE_H - MARGIN_PT;
  const colWidths = scaleWidths(rawWidths, printableW);
  const headerH = 28;
  const footerH = isForm7 ? 114 : 185;

  const startNewPage = () => {
    if (isFirstPage) {
      isFirstPage = false;
      return;
    }
    doc.addPage([LANDSCAPE_H, LANDSCAPE_W], 'landscape');
  };

  const measured = measureOfficialRows(doc, reportType, list, colWidths);

  // Dry-run pagination to determine exact page count (used in MPWRS certification box)
  const firstPageHeaderEnd = (() => {
    const baseLines = isForm7 ? 4 * 13 + 22 + 16 : 3 * 13 + 14 + 18;
    return MARGIN_PT + baseLines + headerH;
  })();
  const contPageHeaderEnd = MARGIN_PT + headerH;

  const pages: Array<{ rows: MeasuredOfficialRow[]; isFirst: boolean }> = [];
  if (measured.length === 0) {
    pages.push({ rows: [], isFirst: true });
  } else {
    let currRows: MeasuredOfficialRow[] = [];
    let currY = firstPageHeaderEnd;
    for (const r of measured) {
      if (currRows.length > 0 && currY + r.totalH > maxY) {
        pages.push({ rows: currRows, isFirst: pages.length === 0 });
        currRows = [r];
        currY = contPageHeaderEnd + r.totalH;
      } else {
        currRows.push(r);
        currY += r.totalH;
      }
    }
    pages.push({ rows: currRows, isFirst: pages.length === 0 });
  }

  // Check if footer fits on the last page; otherwise add a dedicated footer page
  const lastPage = pages[pages.length - 1];
  const lastTableHeight =
    lastPage.rows.length > 0
      ? lastPage.rows.reduce((sum, r) => sum + r.totalH, 0)
      : 22;
  const lastStartY = lastPage.isFirst ? firstPageHeaderEnd : contPageHeaderEnd;
  const footerFits = lastStartY + lastTableHeight + footerH <= maxY;
  const totalPages = pages.length + (footerFits ? 0 : 1);

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pg = pages[pIdx];
    startNewPage();
    let y = MARGIN_PT;
    if (pg.isFirst) {
      y = drawOfficialReportHeader(doc, reportType, settings, monthLabel, colWidths, MARGIN_PT, y, printableW);
    }
    const tableTopY = y;
    y = drawOfficialTableHeader(doc, reportType, colWidths, MARGIN_PT, y, headerH);

    if (pg.rows.length === 0) {
      drawRectBorder(doc, MARGIN_PT, y, printableW, 22, LINE_THIN);
      y += 22;
    } else {
      for (const r of pg.rows) {
        drawOfficialRow(doc, reportType, r, colWidths, MARGIN_PT, y);
        y += r.totalH;
      }
    }

    // Crisp medium outer box around the table section on this page
    drawRectBorder(doc, MARGIN_PT, tableTopY, printableW, y - tableTopY, LINE_MEDIUM);

    const isLast = pIdx === pages.length - 1;
    if (isLast && footerFits) {
      if (isForm7) {
        drawForm7Signatories(doc, reportType, settings, colWidths, MARGIN_PT, y);
      } else {
        drawMpwrsCertification(doc, settings, monthLabel, colWidths, MARGIN_PT, y, printableW, list.length, totalPages);
      }
    }
  }

  if (!footerFits) {
    startNewPage();
    if (isForm7) {
      drawForm7Signatories(doc, reportType, settings, colWidths, MARGIN_PT, MARGIN_PT);
    } else {
      drawMpwrsCertification(doc, settings, monthLabel, colWidths, MARGIN_PT, MARGIN_PT, printableW, list.length, totalPages);
    }
  }
}

function appendTransmittalPages(
  doc: jsPDF,
  group: 'JHS' | 'SHS',
  list: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  monthLabel: string,
  depedSealDataUrl: string | null = null
): void {
  const isShs = group === 'SHS';
  doc.addPage([PORTRAIT_W, PORTRAIT_H], 'portrait');

  const printableW = PORTRAIT_W - MARGIN_PT * 2;
  const maxY = PORTRAIT_H - MARGIN_PT;
  const x0 = MARGIN_PT;
  const colWidths = scaleWidths([5, 14, 27, 14, 17, 21], printableW);
  const xs = colXPositions(colWidths, x0);

  const safeSeal =
    depedSealDataUrl ||
    (isSafeRasterLogoDataUrl(settings.schoolLogoDataUrl) ? settings.schoolLogoDataUrl : null);

  const districtValue = (settings.districtName || '').trim();
  const divisionLine = (settings.divisionHeaderLine || '').trim();
  const defaultSchoolAssign = (settings.transmittalSchoolLabel || settings.schoolName || '').trim();
  const regionLine = extractRegionFilipino(settings.regionDivision);
  const psdsName = (settings.psdsName || '').trim();
  const psdsTitle = (settings.psdsTitle || '').trim();
  const psdsDistrict = (
    settings.psdsDistrict || (districtValue ? `${districtValue} District` : '')
  ).trim();

  let y = MARGIN_PT;
  if (safeSeal) {
    try {
      const formatMatch = safeSeal.match(/^data:image\/(png|jpeg|jpg|webp);base64,/i);
      const ext = formatMatch?.[1]?.toLowerCase();
      const imgFmt =
        ext === 'jpeg' || ext === 'jpg' ? 'JPEG' : ext === 'webp' ? 'WEBP' : 'PNG';
      const logoSize = 46;
      doc.addImage(safeSeal, imgFmt, x0 + (printableW - logoSize) / 2, y, logoSize, logoSize);
      y += logoSize + 4;
    } catch {
      y += 4;
    }
  }

  // Official Filipino DepEd Letterhead
  drawAlignedLines(doc, ['Republika ng Pilipinas'], x0, y, printableW, 13, {
    family: 'times',
    size: 9.5,
    hAlign: 'center',
    vAlign: 'middle',
  });
  y += 13;
  drawAlignedLines(doc, ['Kagawaran ng Edukasyon'], x0, y, printableW, 18, {
    family: 'times',
    size: 14.5,
    bold: true,
    hAlign: 'center',
    vAlign: 'middle',
  });
  y += 18;
  if (regionLine) {
    drawAlignedLines(doc, [regionLine], x0, y, printableW, 13, {
      family: 'times',
      size: 9.5,
      bold: true,
      hAlign: 'center',
      vAlign: 'middle',
    });
    y += 13;
  }
  if (divisionLine) {
    drawAlignedLines(doc, [divisionLine], x0, y, printableW, 14, {
      family: 'times',
      size: 10,
      bold: true,
      hAlign: 'center',
      vAlign: 'middle',
    });
    y += 14;
  }

  // Double bottom rule
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.line(x0, y + 1, x0 + printableW, y + 1);
  doc.setLineWidth(0.5);
  doc.line(x0, y + 3.2, x0 + printableW, y + 3.2);
  y += 10;

  // Title
  drawAlignedLines(
    doc,
    [
      isShs
        ? 'Transmittal of Summary List of SHS Teaching and Non-Teaching Personnel'
        : 'Transmittal of Summary List of Teaching and Non-Teaching Personnel',
    ],
    x0,
    y,
    printableW,
    16,
    {
      family: 'times',
      size: 10.5,
      bold: true,
      hAlign: 'center',
      vAlign: 'middle',
    }
  );
  y += 22;

  const lblW = colWidths[0] + colWidths[1];
  drawAlignedLines(doc, ['District:'], x0, y, lblW, 13, {
    family: 'times',
    size: 9.5,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, [districtValue], x0 + lblW, y, printableW - lblW, 13, {
    family: 'times',
    size: 9.5,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 2,
  });
  y += 14;
  drawAlignedLines(doc, ['Month/Period Covered:'], x0, y, lblW, 13, {
    family: 'times',
    size: 9.5,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 1,
  });
  drawAlignedLines(doc, [monthLabel], x0 + lblW, y, printableW - lblW, 13, {
    family: 'times',
    size: 9.5,
    bold: true,
    hAlign: 'left',
    vAlign: 'middle',
    padX: 2,
  });
  y += 19;

  const headerH = 40;
  const headers = [
    'No.',
    'CORRECT EMPLOYEE NUMBER\n(Sequential Order)',
    'Name of Employee',
    'Position',
    'School/Assignment',
    isShs ? 'Remark:' : 'Remarks',
  ];

  const drawTransmittalHeader = (topY: number): number => {
    for (let c = 0; c < headers.length; c++) {
      drawRectBorder(doc, xs[c], topY, colWidths[c], headerH, LINE_THIN);
      const lines = wrapTextToWidth(doc, headers[c], colWidths[c] - 5, 'times', 8.3, true);
      drawAlignedLines(doc, lines, xs[c], topY, colWidths[c], headerH, {
        family: 'times',
        size: 8.3,
        bold: true,
        hAlign: 'center',
        vAlign: 'middle',
        lineFactor: 1.15,
      });
    }
    drawRectBorder(doc, x0, topY, printableW, headerH, LINE_MEDIUM);
    return topY + headerH;
  };

  let tableTopY = y;
  y = drawTransmittalHeader(y);

  if (list.length === 0) {
    drawRectBorder(doc, x0, y, printableW, 24, LINE_THIN);
    y += 24;
    drawRectBorder(doc, x0, tableTopY, printableW, y - tableTopY, LINE_MEDIUM);
  } else {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const assignment = s.schoolAssignment?.trim() || defaultSchoolAssign;
      const cellLines = [
        [String(i + 1)],
        [s.employee.empNo || ''],
        wrapTextToWidth(doc, s.employee.name, colWidths[2] - 6, 'times', 8.5),
        wrapTextToWidth(doc, s.employee.positionTitle, colWidths[3] - 5, 'times', 8.5),
        wrapTextToWidth(doc, assignment, colWidths[4] - 5, 'times', 8.5),
        wrapTextToWidth(doc, s.remarksText, colWidths[5] - 5, 'times', 8.5),
      ];
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = Math.max(15.5, maxLines * 10.2 + 4.5);

      if (i > 0 && y + rowH > maxY) {
        drawRectBorder(doc, x0, tableTopY, printableW, y - tableTopY, LINE_MEDIUM);
        doc.addPage([PORTRAIT_W, PORTRAIT_H], 'portrait');
        y = MARGIN_PT;
        tableTopY = y;
        y = drawTransmittalHeader(y);
      }

      for (let c = 0; c < cellLines.length; c++) {
        drawRectBorder(doc, xs[c], y, colWidths[c], rowH, LINE_THIN);
        drawAlignedLines(doc, cellLines[c], xs[c], y, colWidths[c], rowH, {
          family: 'times',
          size: 8.5,
          hAlign: c === 2 ? 'left' : 'center',
          vAlign: 'middle',
          padX: c === 2 ? 3.5 : 2,
          lineFactor: 1.15,
        });
      }
      y += rowH;
    }
    drawRectBorder(doc, x0, tableTopY, printableW, y - tableTopY, LINE_MEDIUM);
  }

  // Two stacked bordered CERTIFICATION boxes (Prepared by + Certified Correct / PSDS)
  const boxH = 128;
  const neededH = 10 + boxH * 2;
  if (y + neededH > maxY) {
    doc.addPage([PORTRAIT_W, PORTRAIT_H], 'portrait');
    y = MARGIN_PT;
  } else {
    y += 10;
  }

  const drawCertBox = (
    topY: number,
    bodyText: string,
    roleLabel: string,
    personName: string,
    personTitle: string,
    personSubLine: string
  ) => {
    drawRectBorder(doc, x0, topY, printableW, boxH, LINE_MEDIUM);
    drawAlignedLines(doc, ['CERTIFICATION'], x0, topY + 2, printableW, 16, {
      family: 'times',
      size: 9.5,
      bold: true,
      hAlign: 'center',
      vAlign: 'middle',
    });
    const bodyLines = wrapTextToWidth(doc, bodyText, printableW - 14, 'times', 8.8);
    drawAlignedLines(doc, bodyLines, x0 + 6, topY + 19, printableW - 12, 42, {
      family: 'times',
      size: 8.8,
      hAlign: 'left',
      vAlign: 'top',
      padX: 2,
      lineFactor: 1.2,
    });
    drawAlignedLines(doc, [roleLabel], x0 + 6, topY + 62, printableW - 12, 13, {
      family: 'times',
      size: 8.8,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 2,
    });
    drawAlignedLines(doc, [personName.toUpperCase()], x0 + 6, topY + 91, printableW - 12, 13, {
      family: 'times',
      size: 9.2,
      bold: true,
      hAlign: 'left',
      vAlign: 'middle',
      padX: 2,
    });
    const subLines = [personTitle, personSubLine].filter(Boolean);
    drawAlignedLines(doc, subLines, x0 + 6, topY + 104, printableW - 12, 21, {
      family: 'times',
      size: 8.7,
      hAlign: 'left',
      vAlign: 'top',
      padX: 2,
      lineFactor: 1.18,
    });
  };

  drawCertBox(
    y,
    'I hereby certify that the foregoing information is the true, correct, and complete record of absences, undertime, separation from the service, transfers, and other personnel actions, if any, incurred by the above-listed personnel, based on and taken from the entries in the accompanying Monthly Payroll Worksheet and Report of Service.',
    'Prepared by:',
    settings.preparedByName || '',
    settings.preparedByTitle || '',
    formatSchoolDisplayLine(settings.schoolName || '')
  );

  drawCertBox(
    y + boxH,
    'I hereby certify that the foregoing information is the true, correct, and complete record of absences, undertime, separation from the service, transfers, and other personnel actions, if any, based on the above-listed personnel review conducted vis-a-vis the corresponding Monthly Payroll Worksheet and Report of Service (MPWRS).',
    'Certified Correct:',
    psdsName,
    psdsTitle,
    psdsDistrict
  );
}

/**
 * Builds the combined PDF document containing all 6 official DepEd reports:
 * JHS Form 7 | SHS Form 7 | JHS MPWRS | SHS MPWRS (13" x 8.5" landscape)
 * JHS Transmittal | SHS Transmittal (8" x 13" portrait)
 */
export function buildAllReportsPdfDoc(
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number,
  hideNoneRowsForMpwrs = false,
  depedSealDataUrl: string | null = null
): jsPDF {
  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: [LANDSCAPE_H, LANDSCAPE_W],
    compress: true,
  });

  const jhsList = summaries
    .filter((s) => resolvePayrollGroup(s.employee) === 'JHS')
    .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));
  const shsList = summaries
    .filter((s) => resolvePayrollGroup(s.employee) === 'SHS')
    .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

  const filterMpwrs = (list: ComputedEmployeeSummary[]) =>
    hideNoneRowsForMpwrs
      ? list.filter(
          (s) =>
            s.form7TotalMins > 0 ||
            s.reasonText.toUpperCase() !== 'NONE' ||
            s.divisionActionText.toUpperCase() !== 'NONE' ||
            Boolean(s.statusNote)
        )
      : list;

  appendOfficialReportPages(doc, true, 'jhs_form7', jhsList, settings, monthLabel);
  appendOfficialReportPages(doc, false, 'shs_form7', shsList, settings, monthLabel);
  appendOfficialReportPages(doc, false, 'jhs_mpwrs', filterMpwrs(jhsList), settings, monthLabel);
  appendOfficialReportPages(doc, false, 'shs_mpwrs', filterMpwrs(shsList), settings, monthLabel);
  appendTransmittalPages(doc, 'JHS', jhsList, settings, monthLabel, depedSealDataUrl);
  appendTransmittalPages(doc, 'SHS', shsList, settings, monthLabel, depedSealDataUrl);

  return doc;
}

export async function exportAllReportsPdf(
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number,
  hideNoneRowsForMpwrs = false
): Promise<number> {
  const depedSealDataUrl = await loadDepEdSealDataUrl();
  const doc = buildAllReportsPdfDoc(
    summaries,
    settings,
    month,
    year,
    hideNoneRowsForMpwrs,
    depedSealDataUrl
  );
  const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
  doc.save(`All_Reports_${safeMonth}.pdf`);
  return doc.getNumberOfPages();
}
