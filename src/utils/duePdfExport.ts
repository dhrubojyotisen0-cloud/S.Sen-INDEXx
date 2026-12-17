import type { DueEntry } from '../types/fleet';
import { formatCurrency, formatDateDisplay } from '../data/seed';

export interface DuePdfExportParams {
  drivers: string[];
  dueMap: Record<string, DueEntry[]>;
  selectedDriver: string;
  scope: 'current' | 'all';
  month: string; // 'YYYY-MM' or 'ALL'
  includePending: boolean;
}

export interface DuePdfExportResult {
  exportedCount: number;
  filename: string;
}

function formatMonthTitle(ym: string): string {
  if (ym === 'ALL') return 'All Months (Full Ledger)';
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export async function downloadDueListPdf({
  drivers,
  dueMap,
  selectedDriver,
  scope,
  month,
  includePending,
}: DuePdfExportParams): Promise<DuePdfExportResult> {
  const targetDrivers =
    scope === 'all' ? drivers : selectedDriver ? [selectedDriver] : [];

  const isAllDrivers = scope === 'all';
  const isSingleMonth = month !== 'ALL';

  let exportedCount = 0;
  let openingBalanceTotal = 0;
  let approvedDueTotal = 0;
  let approvedRecoveryTotal = 0;
  let pendingDueTotal = 0;
  let pendingRecoveryTotal = 0;

  type TableRow = string[];
  const bodyRows: TableRow[] = [];

  targetDrivers.forEach((driverName) => {
    const sorted = [...(dueMap[driverName] || [])].sort((a, b) =>
      (a.d || '').localeCompare(b.d || '')
    );

    let runningBalance = 0;
    let driverOpening = 0;
    let driverApprovedDue = 0;
    let driverApprovedRec = 0;
    let driverPendingDue = 0;
    let driverPendingRec = 0;
    const driverRows: TableRow[] = [];

    sorted.forEach((row) => {
      const entryYm = (row.d || '').slice(0, 7);
      const dueAmt = Number(row.du) || 0;
      const recAmt = Number(row.re) || 0;

      if (isSingleMonth && entryYm && entryYm < month) {
        if (row.ok) {
          runningBalance += dueAmt - recAmt;
          driverOpening += dueAmt - recAmt;
        }
        return;
      }

      if (isSingleMonth && entryYm !== month) {
        return;
      }

      if (!includePending && !row.ok) {
        return;
      }

      if (row.ok) {
        runningBalance += dueAmt - recAmt;
        driverApprovedDue += dueAmt;
        driverApprovedRec += recAmt;
      } else {
        driverPendingDue += dueAmt;
        driverPendingRec += recAmt;
      }

      exportedCount++;
      const rowNo = String(exportedCount);
      const dateStr = formatDateDisplay(row.d || '');
      const dueStr = dueAmt > 0 ? `Rs ${formatCurrency(dueAmt)}` : '-';
      const recStr = recAmt > 0 ? `Rs ${formatCurrency(recAmt)}` : '-';
      const remarksStr = (row.r || '').trim() || '-';
      const statusStr = row.ok ? 'Approved' : 'Pending';
      const balStr = `Rs ${formatCurrency(runningBalance)}`;

      if (isAllDrivers) {
        driverRows.push([
          rowNo,
          driverName,
          dateStr,
          dueStr,
          recStr,
          remarksStr,
          statusStr,
          balStr,
        ]);
      } else {
        driverRows.push([
          rowNo,
          dateStr,
          dueStr,
          recStr,
          remarksStr,
          statusStr,
          balStr,
        ]);
      }
    });

    if (driverRows.length > 0) {
      openingBalanceTotal += driverOpening;
      approvedDueTotal += driverApprovedDue;
      approvedRecoveryTotal += driverApprovedRec;
      pendingDueTotal += driverPendingDue;
      pendingRecoveryTotal += driverPendingRec;
      bodyRows.push(...driverRows);
    }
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
  const contentWidth = pageWidth - marginX * 2;

  // Header Banner
  doc.setFillColor(20, 27, 12);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setFillColor(163, 230, 53);
  doc.rect(0, 28.5, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('APNA AUTO', marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(217, 249, 157);
  doc.text('MONTHLY DUE & RECOVERY STATEMENT', marginX, 20.5);

  const periodLabel = formatMonthTitle(month);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(periodLabel, pageWidth - marginX, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const generatedLabel = `Generated: ${new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}`;
  doc.text(generatedLabel, pageWidth - marginX, 20.5, { align: 'right' });

  // Person & Scope Info Line
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  const personTitle = isAllDrivers
    ? `Person: All Registered (${targetDrivers.length})`
    : `Person: ${selectedDriver}`;
  doc.text(personTitle, marginX, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Entries: ${exportedCount} · ${includePending ? 'Approved + Pending' : 'Approved Only'}`,
    pageWidth - marginX,
    38,
    { align: 'right' }
  );

  // Summary Cards
  const netPeriodBalance = approvedDueTotal - approvedRecoveryTotal;
  const closingBalance = openingBalanceTotal + netPeriodBalance;

  const cards = isSingleMonth
    ? [
        {
          label: 'Previous Balance',
          value: `Rs ${formatCurrency(openingBalanceTotal)}`,
          rgb: [51, 65, 85] as const,
        },
        {
          label: 'Month Due',
          value: `Rs ${formatCurrency(approvedDueTotal)}`,
          rgb: [220, 38, 38] as const,
        },
        {
          label: 'Month Recovery',
          value: `Rs ${formatCurrency(approvedRecoveryTotal)}`,
          rgb: [5, 150, 105] as const,
        },
        {
          label: 'Closing Balance',
          value: `Rs ${formatCurrency(closingBalance)}`,
          rgb: [15, 23, 42] as const,
        },
      ]
    : [
        {
          label: 'Total Due (Approved)',
          value: `Rs ${formatCurrency(approvedDueTotal)}`,
          rgb: [220, 38, 38] as const,
        },
        {
          label: 'Total Recovery (Approved)',
          value: `Rs ${formatCurrency(approvedRecoveryTotal)}`,
          rgb: [5, 150, 105] as const,
        },
        {
          label: 'Net Balance',
          value: `Rs ${formatCurrency(netPeriodBalance)}`,
          rgb: [15, 23, 42] as const,
        },
      ];

  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * (cards.length - 1)) / cards.length;
  const cardY = 42;
  const cardH = 16;

  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cardY, cardWidth, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 3, cardY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(card.rgb[0], card.rgb[1], card.rgb[2]);
    doc.text(card.value, x + 3, cardY + 12.2);
  });

  // Table Head & Foot
  const head = isAllDrivers
    ? [['#', 'Person', 'Date', 'Due', 'Recovery', 'Remarks', 'Status', 'Balance']]
    : [['#', 'Date', 'Due', 'Recovery', 'Remarks', 'Status', 'Balance']];

  const totalDueStr = `Rs ${formatCurrency(approvedDueTotal)}`;
  const totalRecStr = `Rs ${formatCurrency(approvedRecoveryTotal)}`;
  const finalBalStr = `Rs ${formatCurrency(isSingleMonth ? closingBalance : netPeriodBalance)}`;

  const foot = isAllDrivers
    ? [['', 'TOTAL', '(Approved)', totalDueStr, totalRecStr, 'Net / Closing Balance', '', finalBalStr]]
    : [['', 'TOTAL (Approved)', totalDueStr, totalRecStr, 'Net / Closing Balance', '', finalBalStr]];

  if (includePending && (pendingDueTotal > 0 || pendingRecoveryTotal > 0)) {
    const pDue = `Rs ${formatCurrency(pendingDueTotal)}`;
    const pRec = `Rs ${formatCurrency(pendingRecoveryTotal)}`;
    if (isAllDrivers) {
      foot.push(['', 'PENDING', '(Awaiting)', pDue, pRec, 'Excluded from balance', '', '-']);
    } else {
      foot.push(['', 'PENDING (Awaiting)', pDue, pRec, 'Excluded from balance', '', '-']);
    }
  }

  const dueColIdx = isAllDrivers ? 3 : 2;
  const recColIdx = isAllDrivers ? 4 : 3;
  const statusColIdx = isAllDrivers ? 6 : 5;
  const balColIdx = isAllDrivers ? 7 : 6;

  autoTable(doc, {
    startY: cardY + cardH + 6,
    head,
    body: bodyRows,
    foot,
    theme: 'grid',
    margin: { left: marginX, right: marginX, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 2.3, right: 2.5, bottom: 2.3, left: 2.5 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    alternateRowStyles: {
      fillColor: [250, 252, 250],
    },
    columnStyles: isAllDrivers
      ? {
          0: { halign: 'center', cellWidth: 9 },
          1: { fontStyle: 'bold', cellWidth: 23 },
          2: { cellWidth: 21 },
          3: { halign: 'right', cellWidth: 22 },
          4: { halign: 'right', cellWidth: 22 },
          5: { cellWidth: 'auto' },
          6: { halign: 'center', cellWidth: 18 },
          7: { halign: 'right', fontStyle: 'bold', cellWidth: 24 },
        }
      : {
          0: { halign: 'center', cellWidth: 10 },
          1: { cellWidth: 23 },
          2: { halign: 'right', cellWidth: 24 },
          3: { halign: 'right', cellWidth: 24 },
          4: { cellWidth: 'auto' },
          5: { halign: 'center', cellWidth: 20 },
          6: { halign: 'right', fontStyle: 'bold', cellWidth: 26 },
        },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === dueColIdx && data.cell.raw !== '-') {
          data.cell.styles.textColor = [220, 38, 38];
        } else if (data.column.index === recColIdx && data.cell.raw !== '-') {
          data.cell.styles.textColor = [5, 150, 105];
        } else if (data.column.index === statusColIdx) {
          data.cell.styles.textColor =
            data.cell.raw === 'Pending' ? [180, 83, 9] : [5, 150, 105];
        }
      } else if (data.section === 'foot' && data.row.index === 0) {
        if (data.column.index === dueColIdx) {
          data.cell.styles.textColor = [220, 38, 38];
        } else if (data.column.index === recColIdx) {
          data.cell.styles.textColor = [5, 150, 105];
        } else if (data.column.index === balColIdx) {
          data.cell.styles.textColor = [15, 23, 42];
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

  const safeDriverSlug = isAllDrivers
    ? 'all-persons'
    : (selectedDriver || 'person').replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const periodSlug = month === 'ALL' ? 'all-months' : month;
  const filename = `apna-auto-due-${safeDriverSlug}-${periodSlug}.pdf`;

  doc.save(filename);

  return { exportedCount, filename };
}
