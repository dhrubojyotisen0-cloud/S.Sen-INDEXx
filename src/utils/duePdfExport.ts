import type { DueEntry } from '../types/fleet';
import { formatCurrency, formatDateDisplay } from '../data/seed';

export interface DuePdfExportParams {
  drivers: string[];
  dueMap: Record<string, DueEntry[]>;
  selectedDriver: string;
  scope: 'current' | 'all';
  filterMode: 'month' | 'range';
  month: string; // 'YYYY-MM' or 'ALL'
  fromDate: string; // 'YYYY-MM-DD'
  toDate: string; // 'YYYY-MM-DD'
  includePending: boolean;
}

export interface DuePdfExportResult {
  exportedCount: number;
  filename: string;
}

function formatMonthTitle(ym: string): string {
  if (ym === 'ALL') return 'All Months (Entire Statement)';
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function formatRangeTitle(fromDate: string, toDate: string): string {
  if (fromDate && toDate) {
    return `${formatDateDisplay(fromDate)} to ${formatDateDisplay(toDate)}`;
  }
  if (fromDate) return `From ${formatDateDisplay(fromDate)}`;
  if (toDate) return `Up to ${formatDateDisplay(toDate)}`;
  return 'All Dates (Entire Statement)';
}

export async function downloadDueListPdf({
  drivers,
  dueMap,
  selectedDriver,
  scope,
  filterMode,
  month,
  fromDate,
  toDate,
  includePending,
}: DuePdfExportParams): Promise<DuePdfExportResult> {
  const targetDrivers =
    scope === 'all' ? drivers : selectedDriver ? [selectedDriver] : [];

  const isAllDrivers = scope === 'all';
  const isRangeMode = filterMode === 'range';
  const isSingleMonth = !isRangeMode && month !== 'ALL';

  let exportedCount = 0;
  let approvedDueTotal = 0;
  let approvedRecoveryTotal = 0;
  let pendingDueTotal = 0;
  let pendingRecoveryTotal = 0;
  let minIncludedDate = '';
  let maxIncludedDate = '';

  // Keep raw status markers separately so didDrawCell can render a vector green checkmark
  const rowStatuses: boolean[] = [];
  type TableRow = string[];
  const bodyRows: TableRow[] = [];

  targetDrivers.forEach((driverName) => {
    const sorted = [...(dueMap[driverName] || [])].sort((a, b) =>
      (a.d || '').localeCompare(b.d || '')
    );

    sorted.forEach((row) => {
      const entryDate = row.d || '';
      const entryYm = entryDate.slice(0, 7);

      if (isRangeMode) {
        if (fromDate && (!entryDate || entryDate < fromDate)) {
          return;
        }
        if (toDate && (!entryDate || entryDate > toDate)) {
          return;
        }
      } else if (isSingleMonth) {
        if (entryYm !== month) {
          return;
        }
      }

      if (!includePending && !row.ok) {
        return;
      }

      const dueAmt = Number(row.du) || 0;
      const recAmt = Number(row.re) || 0;

      if (row.ok) {
        approvedDueTotal += dueAmt;
        approvedRecoveryTotal += recAmt;
      } else {
        pendingDueTotal += dueAmt;
        pendingRecoveryTotal += recAmt;
      }

      if (entryDate) {
        if (!minIncludedDate || entryDate < minIncludedDate) minIncludedDate = entryDate;
        if (!maxIncludedDate || entryDate > maxIncludedDate) maxIncludedDate = entryDate;
      }

      exportedCount++;
      rowStatuses.push(Boolean(row.ok));

      const dateStr = formatDateDisplay(entryDate) || '-';
      const dueStr = dueAmt > 0 ? `Rs ${formatCurrency(dueAmt)}` : '-';
      const recStr = recAmt > 0 ? `Rs ${formatCurrency(recAmt)}` : '-';
      const remarksStr = (row.r || '').trim() || '-';
      const statusCellText = row.ok ? '' : 'Pending';

      if (isAllDrivers) {
        bodyRows.push([
          driverName,
          dateStr,
          dueStr,
          recStr,
          remarksStr,
          statusCellText,
        ]);
      } else {
        bodyRows.push([dateStr, dueStr, recStr, remarksStr, statusCellText]);
      }
    });
  });

  if (exportedCount === 0) {
    return { exportedCount: 0, filename: '' };
  }

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182mm on A4 portrait

  // Top Header Banner
  doc.setFillColor(20, 27, 12);
  doc.rect(0, 0, pageWidth, 29, 'F');

  doc.setFillColor(163, 230, 53);
  doc.rect(0, 27.6, pageWidth, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('APNA AUTO', marginX, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(217, 249, 157);
  doc.text('STATEMENT', marginX, 20);

  const periodLabel = isRangeMode
    ? formatRangeTitle(fromDate || minIncludedDate, toDate || maxIncludedDate)
    : month === 'ALL' && minIncludedDate && maxIncludedDate
    ? `${formatDateDisplay(minIncludedDate)} to ${formatDateDisplay(maxIncludedDate)}`
    : formatMonthTitle(month);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(periodLabel, pageWidth - marginX, 12.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const generatedLabel = `Generated: ${new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}`;
  doc.text(generatedLabel, pageWidth - marginX, 20, { align: 'right' });

  // Person Name & Period Highlight Strip
  const infoY = 34;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, infoY, contentWidth, 11, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const personTitle = isAllDrivers
    ? `Name: All Persons (${targetDrivers.length})`
    : `Name: ${selectedDriver}`;
  doc.text(personTitle, marginX + 3.5, infoY + 7, { maxWidth: 82 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Period: ${periodLabel}  |  Entries: ${exportedCount}`,
    pageWidth - marginX - 3.5,
    infoY + 7,
    { align: 'right' }
  );

  // Top Summary Cards (3 Clean Boxes: Due, Recovery, Closing Balance — No Previous Balance)
  const closingBalance = approvedDueTotal - approvedRecoveryTotal;
  const formattedClosingBalance =
    closingBalance < 0
      ? `-Rs ${formatCurrency(Math.abs(closingBalance))}`
      : `Rs ${formatCurrency(closingBalance)}`;
  const dueBoxLabel = isSingleMonth ? 'Monthly Due' : 'Total Due';
  const recBoxLabel = isSingleMonth ? 'Monthly Recovery' : 'Total Recovery';
  const closingLabel =
    closingBalance > 0
      ? 'Closing Balance (Due)'
      : closingBalance < 0
      ? 'Closing Balance (Advance)'
      : 'Closing Balance (Settled)';

  const cards = [
    {
      label: dueBoxLabel,
      value: `Rs ${formatCurrency(approvedDueTotal)}`,
      rgb: [220, 38, 38] as const,
      bgRgb: [254, 242, 242] as const,
      borderRgb: [254, 202, 202] as const,
    },
    {
      label: recBoxLabel,
      value: `Rs ${formatCurrency(approvedRecoveryTotal)}`,
      rgb: [5, 150, 105] as const,
      bgRgb: [236, 253, 245] as const,
      borderRgb: [167, 243, 208] as const,
    },
    {
      label: closingLabel,
      value: formattedClosingBalance,
      rgb: [15, 23, 42] as const,
      bgRgb: [241, 245, 249] as const,
      borderRgb: [203, 213, 225] as const,
    },
  ];

  const cardGap = 4;
  const cardWidth = (contentWidth - cardGap * 2) / 3;
  const cardY = infoY + 14;
  const cardH = 16.5;

  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + cardGap);
    doc.setFillColor(card.bgRgb[0], card.bgRgb[1], card.bgRgb[2]);
    doc.setDrawColor(card.borderRgb[0], card.borderRgb[1], card.borderRgb[2]);
    doc.roundedRect(x, cardY, cardWidth, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(card.label, x + 3.5, cardY + 5.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(card.rgb[0], card.rgb[1], card.rgb[2]);
    doc.text(card.value, x + 3.5, cardY + 12.8);
  });

  // Table Head & Foot matching UI Columns: Date | Due | Recovery | Remarks | Status
  const head = isAllDrivers
    ? [['Person', 'Date', 'Due', 'Recovery', 'Remarks', 'Status']]
    : [['Date', 'Due', 'Recovery', 'Remarks', 'Status']];

  const totalDueStr = `Rs ${formatCurrency(approvedDueTotal)}`;
  const totalRecStr = `Rs ${formatCurrency(approvedRecoveryTotal)}`;

  const foot = isAllDrivers
    ? [['TOTAL', '', totalDueStr, totalRecStr, '', '']]
    : [['TOTAL', totalDueStr, totalRecStr, '', '']];

  if (includePending && (pendingDueTotal > 0 || pendingRecoveryTotal > 0)) {
    const pDue = pendingDueTotal > 0 ? `Rs ${formatCurrency(pendingDueTotal)}` : '-';
    const pRec =
      pendingRecoveryTotal > 0 ? `Rs ${formatCurrency(pendingRecoveryTotal)}` : '-';
    if (isAllDrivers) {
      foot.push(['PENDING', '', pDue, pRec, 'Awaiting Admin Approval', '']);
    } else {
      foot.push(['PENDING', pDue, pRec, 'Awaiting Admin Approval', '']);
    }
  }

  const dueColIdx = isAllDrivers ? 2 : 1;
  const recColIdx = isAllDrivers ? 3 : 2;
  const statusColIdx = isAllDrivers ? 5 : 4;

  autoTable(doc, {
    startY: cardY + cardH + 5,
    head,
    body: bodyRows,
    foot,
    showFoot: 'lastPage',
    theme: 'grid',
    margin: { left: marginX, right: marginX, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 2.5, right: 2.8, bottom: 2.5, left: 2.8 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
      minCellHeight: 7.5,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.8,
    },
    alternateRowStyles: {
      fillColor: [250, 252, 250],
    },
    columnStyles: isAllDrivers
      ? {
          0: { fontStyle: 'bold', cellWidth: 28 },
          1: { cellWidth: 25 },
          2: { halign: 'right', cellWidth: 27 },
          3: { halign: 'right', cellWidth: 27 },
          4: { cellWidth: 55 },
          5: { halign: 'center', cellWidth: 20 },
        }
      : {
          0: { cellWidth: 28 },
          1: { halign: 'right', cellWidth: 30 },
          2: { halign: 'right', cellWidth: 30 },
          3: { cellWidth: 72 },
          4: { halign: 'center', cellWidth: 22 },
        },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === dueColIdx || data.column.index === recColIdx) {
          data.cell.styles.halign = 'right';
        } else if (data.column.index === statusColIdx) {
          data.cell.styles.halign = 'center';
        }
      } else if (data.section === 'body') {
        if (data.column.index === dueColIdx && data.cell.raw !== '-') {
          data.cell.styles.textColor = [220, 38, 38];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === recColIdx && data.cell.raw !== '-') {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === statusColIdx) {
          const isApproved = rowStatuses[data.row.index] ?? true;
          if (!isApproved) {
            data.cell.styles.textColor = [180, 83, 9];
            data.cell.styles.fontSize = 7.5;
          }
        }
      } else if (data.section === 'foot' && data.row.index === 0) {
        if (data.column.index === dueColIdx) {
          data.cell.styles.textColor = [220, 38, 38];
          data.cell.styles.halign = 'right';
        } else if (data.column.index === recColIdx) {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.halign = 'right';
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === statusColIdx) {
        const isApproved = rowStatuses[data.row.index] ?? true;
        if (isApproved) {
          // Crisp green CheckCircle2 vector tick matching app UI
          const cx = data.cell.x + data.cell.width / 2;
          const cy = data.cell.y + data.cell.height / 2;
          const r = 2.1;
          doc.setFillColor(240, 253, 244);
          doc.setDrawColor(22, 163, 74);
          doc.setLineWidth(0.35);
          doc.circle(cx, cy, r, 'FD');

          doc.setDrawColor(22, 163, 74);
          doc.setLineWidth(0.45);
          doc.line(cx - 0.95, cy + 0.05, cx - 0.25, cy + 0.8);
          doc.line(cx - 0.25, cy + 0.8, cx + 1.05, cy - 0.7);
        }
      }
    },
    didDrawPage: () => {
      const pageNum = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text('APNA AUTO · Fleet Management System', marginX, pageHeight - 8);
      doc.text(`Page ${pageNum}`, pageWidth - marginX, pageHeight - 8, { align: 'right' });
    },
  });

  // Bottom Final Statement Summary Block (Due Total, Recovery Total, Total Balance / Closing Balance)
  const autoTableDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  let summaryY = (autoTableDoc.lastAutoTable?.finalY ?? 100) + 6;
  const summaryH = 22;

  if (summaryY + summaryH > pageHeight - 16) {
    doc.addPage();
    summaryY = 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('APNA AUTO · Fleet Management System', marginX, pageHeight - 8);
    doc.text(`Page ${doc.getNumberOfPages()}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(163, 230, 53);
  doc.setLineWidth(0.45);
  doc.roundedRect(marginX, summaryY, contentWidth, summaryH, 2.5, 2.5, 'FD');

  const boxColW = contentWidth / 3;
  // Vertical dividers inside summary box
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX + boxColW, summaryY + 3, marginX + boxColW, summaryY + summaryH - 3);
  doc.line(
    marginX + boxColW * 2,
    summaryY + 3,
    marginX + boxColW * 2,
    summaryY + summaryH - 3
  );

  // Col 1: Due Total
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('DUE TOTAL', marginX + 5, summaryY + 7.5);
  doc.setFontSize(11.5);
  doc.setTextColor(220, 38, 38);
  doc.text(`Rs ${formatCurrency(approvedDueTotal)}`, marginX + 5, summaryY + 15.5);

  // Col 2: Recovery Total
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('RECOVERY TOTAL', marginX + boxColW + 5, summaryY + 7.5);
  doc.setFontSize(11.5);
  doc.setTextColor(5, 150, 105);
  doc.text(
    `Rs ${formatCurrency(approvedRecoveryTotal)}`,
    marginX + boxColW + 5,
    summaryY + 15.5
  );

  // Col 3: Total Balance / Closing Balance
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    closingBalance > 0
      ? 'TOTAL BALANCE (DUE)'
      : closingBalance < 0
      ? 'TOTAL BALANCE (ADVANCE)'
      : 'TOTAL BALANCE (SETTLED)',
    marginX + boxColW * 2 + 5,
    summaryY + 7.5
  );
  doc.setFontSize(12.5);
  doc.setTextColor(
    closingBalance > 0 ? 185 : closingBalance < 0 ? 5 : 15,
    closingBalance > 0 ? 28 : closingBalance < 0 ? 150 : 23,
    closingBalance > 0 ? 28 : closingBalance < 0 ? 105 : 42
  );
  doc.text(
    formattedClosingBalance,
    marginX + boxColW * 2 + 5,
    summaryY + 15.5
  );

  const safeDriverSlug = isAllDrivers
    ? 'all-persons'
    : (selectedDriver || 'person').replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const periodSlug = isRangeMode
    ? `${fromDate || minIncludedDate || 'start'}-to-${toDate || maxIncludedDate || 'end'}`
    : month === 'ALL'
    ? 'all-months'
    : month;
  const filename = `apna-auto-due-${safeDriverSlug}-${periodSlug}.pdf`;

  doc.save(filename);

  return { exportedCount, filename };
}
