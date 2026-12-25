import { jsPDF } from 'jspdf';
import {
  MANUAL_VISUAL_HEIGHT,
  MANUAL_VISUAL_SPECS,
  MANUAL_VISUAL_WIDTH,
  renderManualVisualDataUrl,
} from './manualVisuals';

export interface PdfManualPoint {
  lead: string;
  detail: string;
}

export interface PdfManualBlock {
  heading: string;
  points: PdfManualPoint[];
}

export interface PdfManualSection {
  id: string;
  number: string;
  shortTitle: string;
  title: string;
  summary: string;
  blocks: PdfManualBlock[];
  tip?: string;
}

// Convert typographic punctuation into WinAnsi/ASCII characters guaranteed to render
// cleanly in Adobe Acrobat Reader and all standard PDF viewers using core Helvetica fonts.
function toPdfSafeText(input: string): string {
  return String(input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2022/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00F7/g, '/')
    .replace(/\u20B1/g, 'PHP ')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\r\n]/g, '');
}

const COLORS = {
  forest: [20, 54, 44] as const,
  teal: [15, 118, 110] as const,
  tealDark: [17, 94, 89] as const,
  tealSoft: [233, 244, 240] as const,
  tealBorder: [159, 211, 196] as const,
  amber: [217, 119, 6] as const,
  ink: [27, 40, 35] as const,
  inkSec: [68, 87, 80] as const,
  inkMuted: [104, 125, 117] as const,
  border: [212, 223, 217] as const,
  bgLight: [246, 248, 247] as const,
  white: [255, 255, 255] as const,
};

export function downloadUserManualPdf(
  sections: PdfManualSection[],
  appVersion: string,
  filename = 'Payroll Report Generator User Guide.pdf'
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
  });

  doc.setProperties({
    title: toPdfSafeText(`Payroll Report Generator User Guide (v${appVersion})`),
    subject: 'Beginner-friendly visual user manual for Payroll Reports Generator',
    author: 'Payroll Reports Generator',
    keywords: 'Payroll, DTR, Form 7, MPWRS, Transmittal, DepEd, User Guide, Manual',
    creator: `Payroll Reports Generator v${appVersion}`,
  });

  const pageW = doc.internal.pageSize.getWidth(); // 595.28 pt
  const pageH = doc.internal.pageSize.getHeight(); // 841.89 pt
  const marginX = 44;
  const contentW = pageW - marginX * 2;
  const topY = 58;
  const bottomLimitY = pageH - 50;

  // Outline root bookmarks for Adobe Acrobat navigation panel
  doc.outline.add(null, 'Cover', { pageNumber: 1 });

  // =========================================================
  // PAGE 1: COVER PAGE
  // =========================================================
  doc.setFillColor(...COLORS.forest);
  doc.rect(0, 0, pageW, 330, 'F');

  // Subtle accent bar below header
  doc.setFillColor(...COLORS.teal);
  doc.rect(0, 330, pageW, 8, 'F');

  // Cover badge
  doc.setFillColor(31, 75, 62);
  doc.roundedRect(marginX, 78, 218, 24, 5, 5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(170, 224, 205);
  doc.text(
    toPdfSafeText(`ILLUSTRATED USER GUIDE  |  v${appVersion}`),
    marginX + 12,
    93.5
  );

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(32);
  doc.setTextColor(...COLORS.white);
  doc.text('Payroll Report Generator', marginX, 148);
  doc.text('User Guide', marginX, 186);

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13.5);
  doc.setTextColor(210, 230, 222);
  const subtitleLines = doc.splitTextToSize(
    toPdfSafeText(
      'Easy, step-by-step visual instructions for everyday school users. Includes annotated screen guides for every chapter, offline tips, Excel exports, backups, and Windows setup.'
    ),
    contentW - 20
  );
  doc.text(subtitleLines, marginX, 228);

  // Monthly 4-Step Workflow Overview on Cover
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.tealDark);
  doc.text('YOUR 4 SIMPLE STEPS EVERY MONTH', marginX, 392);

  const workflow = [
    {
      num: 'STEP 01',
      title: 'Add Your Staff List',
      desc: 'Download the blank Excel template, fill in your staff starting at Row 5, and upload it in DataSet.',
    },
    {
      num: 'STEP 02',
      title: 'Upload DTR PDFs',
      desc: 'Open Import PDF DTRs and drop your Form 48 or biometric PDFs all at once. Check any Unmatched names.',
    },
    {
      num: 'STEP 03',
      title: 'Check Lates & Leaves',
      desc: 'Open Employee Worksheets, fix any red late/undertime entries, and pick OB, CTO, or approved CSC leaves.',
    },
    {
      num: 'STEP 04',
      title: 'Save & Export Excel',
      desc: 'Download ready-to-print Form 7, MPWRS, and Transmittal files, plus a safe .db backup for your USB drive.',
    },
  ];

  const cardGap = 14;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 98;
  workflow.forEach((step, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = marginX + col * (cardW + cardGap);
    const y = 412 + row * (cardH + cardGap);

    doc.setFillColor(...COLORS.bgLight);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(1);
    doc.roundedRect(x, y, cardW, cardH, 8, 8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.teal);
    doc.text(step.num, x + 16, y + 24);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...COLORS.ink);
    doc.text(toPdfSafeText(step.title), x + 16, y + 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.inkSec);
    const dLines = doc.splitTextToSize(toPdfSafeText(step.desc), cardW - 32);
    doc.text(dLines, x + 16, y + 63);
  });

  // Cover footer note box
  doc.setFillColor(...COLORS.tealSoft);
  doc.setDrawColor(...COLORS.tealBorder);
  doc.roundedRect(marginX, 668, contentW, 82, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.tealDark);
  doc.text('Designed for Every PDF Reader (Offline Ready)', marginX + 18, 694);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.inkSec);
  const footNoteLines = doc.splitTextToSize(
    toPdfSafeText(
      'This PDF uses universal standard fonts and high-clarity embedded illustrations so it opens, searches, and prints cleanly in Adobe Acrobat Reader, Microsoft Edge, Google Chrome, Foxit, and mobile devices. Use the Bookmarks panel on the left or click any topic on the Table of Contents page to jump directly to a chapter.'
    ),
    contentW - 36
  );
  doc.text(footNoteLines, marginX + 18, 713);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    toPdfSafeText(`Payroll Reports Generator  |  Version ${appVersion}  |  School Administrative Edition`),
    pageW / 2,
    804,
    { align: 'center' }
  );

  // =========================================================
  // PAGE 2: TABLE OF CONTENTS (reserved, filled after rendering chapters)
  // =========================================================
  doc.addPage();
  const tocPageNumber = doc.getNumberOfPages();
  doc.outline.add(null, 'Table of Contents', { pageNumber: tocPageNumber });

  const chapterStartPages: Record<string, number> = {};

  // =========================================================
  // CHAPTER PAGES (Each chapter starts on a clean page!)
  // =========================================================
  for (const sec of sections) {
    doc.addPage();
    const startPage = doc.getNumberOfPages();
    chapterStartPages[sec.id] = startPage;
    doc.outline.add(null, toPdfSafeText(`${sec.number}. ${sec.shortTitle}`), {
      pageNumber: startPage,
    });

    let y = topY;

    const ensureSpace = (needed: number) => {
      if (y + needed > bottomLimitY) {
        doc.addPage();
        y = topY;
      }
    };

    // Chapter Header Banner
    doc.setFillColor(...COLORS.tealSoft);
    doc.setDrawColor(...COLORS.tealBorder);
    doc.setLineWidth(0.75);
    const summaryLines = doc.splitTextToSize(toPdfSafeText(sec.summary), contentW - 32);
    const bannerH = 52 + summaryLines.length * 13;
    doc.roundedRect(marginX, y, contentW, bannerH, 8, 8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.tealDark);
    doc.text(toPdfSafeText(`CHAPTER ${sec.number}`), marginX + 16, y + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...COLORS.ink);
    doc.text(toPdfSafeText(sec.title), marginX + 16, y + 38);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.inkSec);
    doc.text(summaryLines, marginX + 16, y + 54);

    y += bannerH + 14;

    // Embedded Visual Screenshot Guide + Numbered Callout Legend
    const spec = MANUAL_VISUAL_SPECS[sec.id];
    const visualUrl = renderManualVisualDataUrl(sec.id);
    if (spec && visualUrl) {
      const imgW = contentW - 16;
      const imgH = (imgW * MANUAL_VISUAL_HEIGHT) / MANUAL_VISUAL_WIDTH;
      const legendColW = (contentW - 28) / 2;

      // Measure legend rows height (2 columns)
      doc.setFontSize(8.2);
      const legendRowHeights: number[] = [];
      for (let i = 0; i < spec.callouts.length; i += 2) {
        const left = spec.callouts[i];
        const right = spec.callouts[i + 1];
        const lLines = doc.splitTextToSize(toPdfSafeText(left.desc), legendColW - 22);
        const rLines = right
          ? doc.splitTextToSize(toPdfSafeText(right.desc), legendColW - 22)
          : [];
        const maxLines = Math.max(lLines.length, rLines.length, 1);
        legendRowHeights.push(14 + maxLines * 10 + 4);
      }
      const legendTotalH = legendRowHeights.reduce((a, b) => a + b, 0);
      const captionLines = doc.splitTextToSize(
        toPdfSafeText(`${spec.figureNumber}: ${spec.caption}`),
        contentW - 20
      );
      const cardTotalH = imgH + 14 + captionLines.length * 10.5 + legendTotalH + 14;

      ensureSpace(cardTotalH + 10);

      // Visual container frame
      doc.setFillColor(...COLORS.white);
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(1);
      doc.roundedRect(marginX, y, contentW, cardTotalH, 7, 7, 'FD');

      // Embedded PNG image
      doc.addImage(
        visualUrl,
        'PNG',
        marginX + 8,
        y + 8,
        imgW,
        imgH,
        `visual_${sec.id}`,
        'FAST'
      );

      // Image subtle inner border
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.5);
      doc.rect(marginX + 8, y + 8, imgW, imgH, 'S');

      // Caption
      let cy = y + 8 + imgH + 14;
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(captionLines, marginX + 10, cy);
      cy += captionLines.length * 10.5 + 4;

      // Callout legend (2 columns with amber numbered circles matching pins)
      spec.callouts.forEach((callout, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const rowTop =
          cy +
          legendRowHeights.slice(0, row).reduce((a, b) => a + b, 0);
        const lx = marginX + 10 + col * (legendColW + 8);

        // Amber number dot
        doc.setFillColor(...COLORS.amber);
        doc.circle(lx + 7, rowTop + 5, 6.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...COLORS.white);
        doc.text(String(callout.num), lx + 7, rowTop + 7.5, { align: 'center' });

        // Label
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(...COLORS.ink);
        doc.text(toPdfSafeText(callout.label), lx + 18, rowTop + 7.5);

        // Description
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.9);
        doc.setTextColor(...COLORS.inkSec);
        const dLines = doc.splitTextToSize(toPdfSafeText(callout.desc), legendColW - 22);
        doc.text(dLines, lx + 18, rowTop + 17.5);
      });

      y += cardTotalH + 18;
    }

    // Chapter Content Blocks
    for (const block of sec.blocks) {
      ensureSpace(34);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.8);
      doc.setTextColor(...COLORS.forest);
      doc.text(toPdfSafeText(block.heading), marginX, y);

      doc.setDrawColor(...COLORS.tealBorder);
      doc.setLineWidth(1);
      doc.line(marginX, y + 4.5, marginX + contentW, y + 4.5);
      y += 18;

      for (const pt of block.points) {
        const combined = `${toPdfSafeText(pt.lead)}: ${toPdfSafeText(pt.detail)}`;
        const wrapped = doc.splitTextToSize(combined, contentW - 18);
        const needed = wrapped.length * 13.5 + 8;
        ensureSpace(needed);

        // Bullet circle
        doc.setFillColor(...COLORS.teal);
        doc.circle(marginX + 5, y - 3, 2.3, 'F');

        // Render bold lead + regular detail cleanly across wrapped lines
        const leadText = `${toPdfSafeText(pt.lead)}: `;
        const firstLineX = marginX + 14;
        const maxLineW = contentW - 18;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.8);
        const leadW = doc.getTextWidth(leadText);

        if (leadW < maxLineW * 0.72) {
          doc.setTextColor(...COLORS.ink);
          doc.text(leadText, firstLineX, y);

          const remainingFirst = maxLineW - leadW;
          const detailSafe = toPdfSafeText(pt.detail);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...COLORS.inkSec);

          const words = detailSafe.split(' ');
          let firstLineRest = '';
          let splitIdx = 0;
          for (let i = 0; i < words.length; i += 1) {
            const candidate = firstLineRest ? `${firstLineRest} ${words[i]}` : words[i];
            if (doc.getTextWidth(candidate) <= remainingFirst) {
              firstLineRest = candidate;
              splitIdx = i + 1;
            } else {
              break;
            }
          }
          if (firstLineRest) {
            doc.text(firstLineRest, firstLineX + leadW, y);
          }
          const leftover = words.slice(splitIdx).join(' ');
          if (leftover) {
            const moreLines = doc.splitTextToSize(leftover, maxLineW);
            doc.text(moreLines, firstLineX, y + 13.5);
            y += (1 + moreLines.length) * 13.5 + 6;
          } else {
            y += 13.5 + 6;
          }
        } else {
          const leadLines = doc.splitTextToSize(leadText.trim(), maxLineW);
          doc.setTextColor(...COLORS.ink);
          doc.text(leadLines, firstLineX, y);
          y += leadLines.length * 13.5;

          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...COLORS.inkSec);
          const dLines = doc.splitTextToSize(toPdfSafeText(pt.detail), maxLineW);
          doc.text(dLines, firstLineX, y);
          y += dLines.length * 13.5 + 6;
        }
      }
      y += 8;
    }

    // Helpful Tip Callout Box
    if (sec.tip) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.4);
      const tipLines = doc.splitTextToSize(
        toPdfSafeText(`Helpful Tip: ${sec.tip}`),
        contentW - 30
      );
      const tipH = tipLines.length * 13 + 18;
      ensureSpace(tipH + 6);

      doc.setFillColor(...COLORS.tealSoft);
      doc.setDrawColor(...COLORS.tealBorder);
      doc.roundedRect(marginX, y, contentW, tipH, 6, 6, 'FD');

      // Left teal stripe
      doc.setFillColor(...COLORS.teal);
      doc.rect(marginX, y, 4, tipH, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.3);
      doc.setTextColor(...COLORS.tealDark);
      doc.text(tipLines, marginX + 16, y + 18);
      y += tipH + 10;
    }
  }

  // =========================================================
  // BACKFILL PAGE 2: TABLE OF CONTENTS WITH ACCURATE PAGE # & LINKS
  // =========================================================
  doc.setPage(tocPageNumber);
  let ty = topY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.forest);
  doc.text('Table of Contents', marginX, ty);
  ty += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    'Click any chapter below to jump straight to that page inside Adobe Acrobat or your PDF viewer.',
    marginX,
    ty + 12
  );
  ty += 34;

  for (const sec of sections) {
    const pNum = chapterStartPages[sec.id] || 1;
    const rowY = ty;
    const rowH = 52;

    doc.setFillColor(...COLORS.bgLight);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.75);
    doc.roundedRect(marginX, rowY, contentW, rowH, 6, 6, 'FD');

    // Number pill box
    doc.setFillColor(...COLORS.teal);
    doc.roundedRect(marginX + 10, rowY + 11, 30, 30, 5, 5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.white);
    doc.text(sec.number, marginX + 25, rowY + 30, { align: 'center' });

    // Chapter title & short summary
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.2);
    doc.setTextColor(...COLORS.ink);
    doc.text(toPdfSafeText(sec.title), marginX + 52, rowY + 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.7);
    doc.setTextColor(...COLORS.inkMuted);
    const shortSum = doc.splitTextToSize(toPdfSafeText(sec.summary), contentW - 118);
    doc.text(shortSum[0] || '', marginX + 52, rowY + 38);

    // Right-aligned page number
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.tealDark);
    doc.text(`Page ${pNum}`, marginX + contentW - 14, rowY + 29, { align: 'right' });

    // Clickable internal link across whole TOC row
    doc.link(marginX, rowY, contentW, rowH, { pageNumber: pNum });

    ty += rowH + 10;
  }

  // =========================================================
  // RUNNING HEADERS & FOOTERS ON ALL CONTENT PAGES (Pages 2..N)
  // =========================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p += 1) {
    doc.setPage(p);

    // Header
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(
      toPdfSafeText(`Payroll Report Generator User Guide (v${appVersion})`),
      marginX,
      32
    );
    doc.text(
      p === tocPageNumber ? 'Table of Contents' : 'Visual Step-by-Step Guide',
      pageW - marginX,
      32,
      { align: 'right' }
    );
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.5);
    doc.line(marginX, 38, pageW - marginX, 38);

    // Footer
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageH - 36, pageW - marginX, pageH - 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Easy School Edition  |  Readable in Adobe Acrobat & All PDF Readers', marginX, pageH - 22);
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 22, { align: 'right' });
  }

  doc.save(filename);
}
