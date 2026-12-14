import React, { useMemo, useRef, useState } from 'react';
import {
  Car,
  ImagePlus,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  X,
  Eye,
  Maximize2,
  Pencil,
  Trash2,
  Plus,
  Lock,
  Fuel,
  Calendar,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import type {
  AppState,
  VehicleDocRecord,
  VehicleDocumentItem,
} from '../types/fleet';
import {
  MPARIVAHAN_STANDARD_DOCS,
  formatDocDate,
  formatDocTypeFullLabel,
  formatVehiclePlate,
  getVehicleSummaryRows,
  normalizeDocTypeKey,
  normalizePlateKey,
  prepareDocImages,
  type VehicleSummaryRow,
} from '../utils/docStatus';
import { Modal } from './Modal';

interface VehicleDocumentsPanelProps {
  state: AppState;
  canEdit: boolean;
  onSaveDocRecord: (
    vehicle: string,
    record: VehicleDocRecord,
    actionKind?: 'scan' | 'edit'
  ) => void;
  onDeleteDocRecord: (vehicle: string) => void;
  onInspectVehicle?: (vehicleLabel: string, docCount: number) => void;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice?: (msg: string) => void;
}

interface AnalyzeResponse {
  detectedVehicleNumber?: string;
  rcStatus?: string;
  vehicleClass?: string;
  fuelType?: string;
  registrationDate?: string;
  documents?: Array<{
    docType: string;
    validUpto: string;
    rawText?: string;
  }>;
  error?: string;
}

function normalizeRcStatus(raw?: string): string {
  const clean = (raw || '').trim().toUpperCase();
  if (!clean) return '';
  if (
    clean.includes('NON') ||
    clean.includes('INACTIVE') ||
    clean.includes('NOT ACTIVE') ||
    clean.includes('EXPIRED') ||
    clean.includes('SUSPEND') ||
    clean.includes('CANCEL')
  ) {
    return 'NON-ACTIVE';
  }
  if (clean.includes('ACTIVE')) return 'ACTIVE';
  return clean;
}

export function VehicleDocumentsPanel({
  state,
  canEdit,
  onSaveDocRecord,
  onDeleteDocRecord,
  onInspectVehicle,
  onConfirm,
  onNotice,
}: VehicleDocumentsPanelProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
  const [fullPhotoModal, setFullPhotoModal] = useState<{
    vehicle: string;
    src: string;
  } | null>(null);
  const [pendingPlateModal, setPendingPlateModal] = useState<{
    plateInput: string;
    rcStatus?: string;
    vehicleClass?: string;
    fuelType?: string;
    registrationDate?: string;
    screenshot: string;
    items: VehicleDocumentItem[];
  } | null>(null);
  const [editRecordModal, setEditRecordModal] = useState<{
    recordKey: string;
    vehicle: string;
    rcStatus: string;
    vehicleClass: string;
    fuelType: string;
    registrationDate: string;
    items: VehicleDocumentItem[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const vehicleRows = useMemo(
    () => getVehicleSummaryRows(state.docs),
    [state.docs]
  );

  const filteredVehicleRows = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return vehicleRows;
    const normQ = normalizePlateKey(q);
    const lowerQ = q.toLowerCase();
    return vehicleRows.filter(
      (row) =>
        (normQ && normalizePlateKey(row.displayVehicle).includes(normQ)) ||
        row.displayVehicle.toLowerCase().includes(lowerQ) ||
        (row.record.vehicleClass || '').toLowerCase().includes(lowerQ) ||
        (row.record.fuelType || '').toLowerCase().includes(lowerQ)
    );
  }, [vehicleRows, searchQuery]);

  const activeDetailRow: VehicleSummaryRow | null = useMemo(
    () => vehicleRows.find((r) => r.key === selectedRowKey) || null,
    [vehicleRows, selectedRowKey]
  );

  const saveMergedRecord = (
    exactPlate: string,
    incomingItems: VehicleDocumentItem[],
    thumbDataUrl: string,
    meta: {
      rcStatus?: string;
      vehicleClass?: string;
      fuelType?: string;
      registrationDate?: string;
    },
    actionKind: 'scan' | 'edit' = 'scan'
  ): string => {
    const normalizedKey = normalizePlateKey(exactPlate) || exactPlate;
    const existingEntry = Object.entries(state.docs || {}).find(
      ([k, rec]) =>
        normalizePlateKey(rec.detectedNumber || rec.vehicle || k) === normalizedKey
    );
    const recordKey = existingEntry ? existingEntry[0] : normalizedKey;
    const existingRecord = existingEntry?.[1];

    const mergedItemsMap = new Map<string, VehicleDocumentItem>();
    for (const prevItem of existingRecord?.items || []) {
      mergedItemsMap.set(normalizeDocTypeKey(prevItem.docType || 'Document'), prevItem);
    }
    for (const nextItem of incomingItems) {
      mergedItemsMap.set(normalizeDocTypeKey(nextItem.docType || 'Document'), nextItem);
    }

    const record: VehicleDocRecord = {
      vehicle: exactPlate,
      detectedNumber: exactPlate,
      rcStatus: normalizeRcStatus(meta.rcStatus) || existingRecord?.rcStatus,
      vehicleClass: meta.vehicleClass || existingRecord?.vehicleClass,
      fuelType: meta.fuelType ? meta.fuelType.toUpperCase() : existingRecord?.fuelType,
      registrationDate: meta.registrationDate || existingRecord?.registrationDate,
      updatedAt: new Date().toISOString().slice(0, 10),
      screenshot: thumbDataUrl || existingRecord?.screenshot,
      items: Array.from(mergedItemsMap.values()),
    };

    onSaveDocRecord(recordKey, record, actionKind);
    return recordKey;
  };

  const handleUploadClick = () => {
    setErrorMsg(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAnalyzing(true);
    setErrorMsg(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);

    try {
      const { ocrDataUrl, thumbDataUrl } = await prepareDocImages(file);
      const mimeMatch = ocrDataUrl.match(/^data:([^;]+);base64,/);
      const resolvedMime = mimeMatch?.[1] || file.type || 'image/jpeg';

      const response = await fetch('/api/analyze-vehicle-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          imageBase64: ocrDataUrl,
          mimeType: resolvedMime,
        }),
      });

      const rawBody = await response.text();
      let payload: AnalyzeResponse = {};
      try {
        payload = rawBody ? (JSON.parse(rawBody) as AnalyzeResponse) : {};
      } catch {
        throw new Error(
          response.ok
            ? 'Unexpected response from server. Please try again.'
            : `Server error (${response.status}). Please try again.`
        );
      }
      if (!response.ok) {
        throw new Error(
          payload.error || 'Could not analyze the document screenshot.'
        );
      }

      const rawDocs = Array.isArray(payload.documents) ? payload.documents : [];
      const cleanRcStatus = normalizeRcStatus(payload.rcStatus);
      const cleanVehicleClass = payload.vehicleClass?.trim() || undefined;
      const cleanFuelType = payload.fuelType?.trim().toUpperCase() || undefined;
      const cleanRegDate = payload.registrationDate?.trim() || undefined;
      const exactPlate = payload.detectedVehicleNumber
        ? formatVehiclePlate(payload.detectedVehicleNumber)
        : '';

      if (
        rawDocs.length === 0 &&
        !exactPlate &&
        !cleanRegDate &&
        !cleanVehicleClass &&
        !cleanFuelType &&
        !cleanRcStatus
      ) {
        throw new Error(
          'Could not read vehicle details from this image. Please upload a clearer mParivahan screenshot.'
        );
      }

      const incomingItems: VehicleDocumentItem[] =
        rawDocs.length > 0
          ? rawDocs
              .filter((d) => (d.validUpto || d.rawText || '').trim())
              .map((doc, idx) => ({
                id: `${Date.now()}-${idx}`,
                docType: (doc.docType || 'Document').trim(),
                validUpto: (doc.validUpto || doc.rawText || '').trim(),
                rawText: doc.rawText?.trim(),
              }))
          : [
              {
                id: `${Date.now()}-0`,
                docType: 'RC',
                validUpto: cleanRegDate || new Date().toISOString().slice(0, 10),
                rawText: 'RC Details',
              },
            ];

      if (!exactPlate) {
        setPendingPlateModal({
          plateInput: '',
          rcStatus: cleanRcStatus || undefined,
          vehicleClass: cleanVehicleClass,
          fuelType: cleanFuelType,
          registrationDate: cleanRegDate,
          screenshot: thumbDataUrl,
          items: incomingItems,
        });
        return;
      }

      const savedKey = saveMergedRecord(
        exactPlate,
        incomingItems,
        thumbDataUrl,
        {
          rcStatus: cleanRcStatus || undefined,
          vehicleClass: cleanVehicleClass,
          fuelType: cleanFuelType,
          registrationDate: cleanRegDate,
        },
        'scan'
      );
      setSelectedRowKey(savedKey);
      onNotice?.(`Saved mParivahan details & photo for ${exactPlate}.`);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Upload timed out. Please try uploading the screenshot again.');
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to analyze vehicle document screenshot.';
        setErrorMsg(msg);
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setAnalyzing(false);
    }
  };

  const handleConfirmPendingPlate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPlateModal) return;
    const exactPlate = formatVehiclePlate(pendingPlateModal.plateInput);
    if (!exactPlate) return;
    const savedKey = saveMergedRecord(
      exactPlate,
      pendingPlateModal.items,
      pendingPlateModal.screenshot,
      {
        rcStatus: pendingPlateModal.rcStatus,
        vehicleClass: pendingPlateModal.vehicleClass,
        fuelType: pendingPlateModal.fuelType,
        registrationDate: pendingPlateModal.registrationDate,
      },
      'scan'
    );
    setPendingPlateModal(null);
    setSelectedRowKey(savedKey);
    onNotice?.(`Saved mParivahan details & photo for ${exactPlate}.`);
  };

  const handleSaveEditedRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRecordModal || !canEdit) return;
    const existing = state.docs?.[editRecordModal.recordKey];
    if (!existing) return;

    const cleanVehicle = formatVehiclePlate(editRecordModal.vehicle) || existing.vehicle;
    const cleanItems = editRecordModal.items
      .map((item, idx) => ({
        ...item,
        id: item.id || `${Date.now()}-${idx}`,
        docType: item.docType.trim(),
        validUpto: item.validUpto.trim(),
      }))
      .filter((item) => item.docType && item.validUpto);

    if (cleanItems.length === 0) {
      onNotice?.('Keep at least one document with a type and valid-upto date.');
      return;
    }

    onSaveDocRecord(
      editRecordModal.recordKey,
      {
        ...existing,
        vehicle: cleanVehicle,
        detectedNumber: cleanVehicle,
        rcStatus: normalizeRcStatus(editRecordModal.rcStatus) || undefined,
        vehicleClass: editRecordModal.vehicleClass.trim() || undefined,
        fuelType: editRecordModal.fuelType.trim().toUpperCase() || undefined,
        registrationDate: editRecordModal.registrationDate.trim() || undefined,
        updatedAt: new Date().toISOString().slice(0, 10),
        items: cleanItems,
      },
      'edit'
    );
    setEditRecordModal(null);
    onNotice?.(`Updated mParivahan documents for ${cleanVehicle}.`);
  };

  const openEditModalForRow = (row: VehicleSummaryRow) => {
    // Ensure standard 5 mParivahan doc rows appear cleanly in edit modal so missing ones can be filled
    const existingByKey = new Map<string, VehicleDocumentItem>();
    const extras: VehicleDocumentItem[] = [];
    for (const item of row.record.items) {
      const k = normalizeDocTypeKey(item.docType);
      if (MPARIVAHAN_STANDARD_DOCS.some((std) => std.key === k) && !existingByKey.has(k)) {
        existingByKey.set(k, { ...item });
      } else {
        extras.push({ ...item });
      }
    }

    const mergedItems: VehicleDocumentItem[] = MPARIVAHAN_STANDARD_DOCS.map((std, idx) => {
      const found = existingByKey.get(std.key);
      return (
        found || {
          id: `${Date.now()}-${idx}`,
          docType: std.shortLabel,
          validUpto: '',
        }
      );
    }).concat(extras);

    setEditRecordModal({
      recordKey: row.key,
      vehicle: row.displayVehicle,
      rcStatus: row.record.rcStatus || '',
      vehicleClass: row.record.vehicleClass || '',
      fuelType: row.record.fuelType || '',
      registrationDate: row.record.registrationDate || '',
      items: mergedItems,
    });
    setSelectedRowKey(null);
  };

  return (
    <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Header: Car icon + mParivahan + Upload Screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300 border border-teal-500/25">
            <Car className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-950 dark:text-white">
              mParivahan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              RC status, class, fuel type, registration &amp; all validity dates
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="sr-only"
        />

        {canEdit ? (
          <button
            type="button"
            onClick={handleUploadClick}
            disabled={analyzing}
            className="glass-btn-accent inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#0c1206] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analyzing…</span>
              </>
            ) : (
              <>
                <ImagePlus className="h-4 w-4" />
                <span>Upload Screenshot</span>
              </>
            )}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5" />
            <span>View Only</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Vehicle Search Bar */}
      {vehicleRows.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vehicle number, class, or fuel (e.g. WB16, LPG, Three Wheeler)"
            aria-label="Search vehicle number"
            className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 pl-10 pr-9 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-lime-500/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Vehicle List */}
      {vehicleRows.length > 0 ? (
        filteredVehicleRows.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-b border-slate-200/80 dark:border-slate-700/80">
                  <th className="py-3 px-4 text-left font-semibold">
                    Vehicle Details
                  </th>
                  <th className="py-3 px-4 text-right font-semibold">
                    Document Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {filteredVehicleRows.map((row) => {
                  const { primaryItem, primaryStatus, expiredCount, expiringCount } = row;
                  const isExpired = primaryStatus.kind === 'expired';
                  const isWarning = primaryStatus.kind === 'expiring';

                  const statusTextColor = isExpired
                    ? 'text-rose-600 dark:text-rose-400'
                    : isWarning
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400';

                  const extraUrgentCount = isExpired
                    ? expiredCount - 1
                    : isWarning
                    ? expiringCount - 1
                    : 0;

                  const rcStat = normalizeRcStatus(row.record.rcStatus);
                  const isRcInactive = rcStat === 'NON-ACTIVE';

                  return (
                    <tr
                      key={row.key}
                      onClick={() => {
                        setSelectedRowKey(row.key);
                        onInspectVehicle?.(row.displayVehicle, row.allEvaluated.length);
                      }}
                      className={`cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        isExpired ? 'border-b-2 border-b-rose-500/80' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-950 dark:text-white">
                              {row.displayVehicle}
                            </span>
                            {rcStat && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                  isRcInactive
                                    ? 'border border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                    : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {isRcInactive ? 'Non-Active' : 'Active'}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {row.record.vehicleClass && (
                              <span>{row.record.vehicleClass}</span>
                            )}
                            {row.record.fuelType && (
                              <span className="inline-flex items-center gap-1 font-semibold text-lime-700 dark:text-lime-300">
                                <Fuel className="h-3 w-3" />
                                {row.record.fuelType}
                              </span>
                            )}
                            {row.record.registrationDate && (
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                Reg: {formatDocDate(row.record.registrationDate)}
                              </span>
                            )}
                          </div>

                          {row.record.screenshot && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFullPhotoModal({
                                  vehicle: row.displayVehicle,
                                  src: row.record.screenshot!,
                                });
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-lime-700 dark:text-lime-300 hover:underline"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View Photo</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className={`py-3.5 px-4 text-right align-top ${statusTextColor}`}>
                        <div className="inline-flex flex-col items-end">
                          <span className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap">
                            {isExpired ? (
                              <XCircle className="h-4 w-4 shrink-0" />
                            ) : isWarning ? (
                              <AlertTriangle className="h-4 w-4 shrink-0" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                            )}
                            <span>
                              {primaryItem.docType} · {primaryStatus.sublabel}
                            </span>
                          </span>
                          <span className="mt-0.5 text-[11px] font-semibold tracking-wide">
                            {isExpired
                              ? `Date Expired${extraUrgentCount > 0 ? ` (+${extraUrgentCount})` : ''}`
                              : isWarning
                              ? `Please Check${extraUrgentCount > 0 ? ` (+${extraUrgentCount})` : ''}`
                              : 'Valid'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300/80 dark:border-slate-700/80 px-4 py-6 text-center text-xs font-medium text-slate-600 dark:text-slate-300">
            No vehicle found matching &ldquo;{searchQuery.trim()}&rdquo;.
          </div>
        )
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300/80 dark:border-slate-700/80 px-4 py-8 text-center text-xs font-medium text-slate-600 dark:text-slate-300">
          Tap Upload Screenshot to scan vehicle documents.
        </div>
      )}

      {/* Full mParivahan Virtual RC Detail Modal (Automatically shows every RC field & uploaded photo) */}
      <Modal
        open={Boolean(activeDetailRow)}
        onClose={() => setSelectedRowKey(null)}
        title={activeDetailRow ? `mParivahan RC — ${activeDetailRow.displayVehicle}` : ''}
        maxWidthClass="max-w-xl"
      >
        {activeDetailRow && (() => {
          const rcStat = normalizeRcStatus(activeDetailRow.record.rcStatus);
          const isRcInactive = rcStat === 'NON-ACTIVE';

          // Map all items into the 5 canonical mParivahan slots + any extra custom documents
          const evaluatedByKey = new Map<
            string,
            { item: VehicleDocumentItem; status: VehicleSummaryRow['primaryStatus'] }
          >();
          const extraEvaluated: Array<{
            item: VehicleDocumentItem;
            status: VehicleSummaryRow['primaryStatus'];
          }> = [];

          for (const entry of activeDetailRow.allEvaluated) {
            const k = normalizeDocTypeKey(entry.item.docType);
            if (MPARIVAHAN_STANDARD_DOCS.some((std) => std.key === k) && !evaluatedByKey.has(k)) {
              evaluatedByKey.set(k, entry);
            } else {
              extraEvaluated.push(entry);
            }
          }

          return (
            <div className="space-y-4">
              {/* Structured Vehicle Metadata Header Grid */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Vehicle Number
                    </span>
                    <span className="font-mono text-base font-bold text-slate-950 dark:text-white">
                      {activeDetailRow.displayVehicle}
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${
                      isRcInactive
                        ? 'border border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : rcStat === 'ACTIVE'
                        ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border border-slate-300 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isRcInactive ? (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    <span>
                      RC Status: {rcStat === 'NON-ACTIVE' ? 'Non-Active' : rcStat === 'ACTIVE' ? 'Active' : 'Not Specified'}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Calendar className="h-3 w-3" />
                      Registration Date
                    </span>
                    <div className="mt-0.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {activeDetailRow.record.registrationDate
                        ? formatDocDate(activeDetailRow.record.registrationDate)
                        : 'Not Listed'}
                    </div>
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Car className="h-3 w-3" />
                      Vehicle Class
                    </span>
                    <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {activeDetailRow.record.vehicleClass || 'Not Listed'}
                    </div>
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Fuel className="h-3 w-3" />
                      Fuel Type
                    </span>
                    <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {activeDetailRow.record.fuelType || 'Not Listed'}
                    </div>
                  </div>
                </div>
              </div>

              {/* All 5 Core mParivahan Validity Fields + Any Additional Docs */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {MPARIVAHAN_STANDARD_DOCS.map((std) => {
                  const found = evaluatedByKey.get(std.key);
                  if (!found) {
                    return (
                      <div
                        key={std.key}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {std.fullLabel}
                          </div>
                          <div className="text-xs font-mono text-slate-400">
                            Not listed in screenshot
                          </div>
                        </div>
                        <span className="text-xs font-medium text-slate-400">—</span>
                      </div>
                    );
                  }

                  const { status } = found;
                  const isExp = status.kind === 'expired';
                  const isWarn = status.kind === 'expiring';
                  const colorClass = isExp
                    ? 'text-rose-600 dark:text-rose-400'
                    : isWarn
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400';

                  return (
                    <div
                      key={std.key}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                        isExp ? 'border-b-2 border-b-rose-500/75' : ''
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {std.fullLabel}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {status.formattedDate}
                        </div>
                      </div>
                      <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colorClass}`}>
                        {isExp ? (
                          <XCircle className="h-4 w-4 shrink-0" />
                        ) : isWarn ? (
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        )}
                        <span>{status.sublabel}</span>
                      </div>
                    </div>
                  );
                })}

                {extraEvaluated.map(({ item, status }) => {
                  const isExp = status.kind === 'expired';
                  const isWarn = status.kind === 'expiring';
                  const colorClass = isExp
                    ? 'text-rose-600 dark:text-rose-400'
                    : isWarn
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400';

                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                        isExp ? 'border-b-2 border-b-rose-500/75' : ''
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatDocTypeFullLabel(item.docType)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {status.formattedDate}
                        </div>
                      </div>
                      <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colorClass}`}>
                        {isExp ? (
                          <XCircle className="h-4 w-4 shrink-0" />
                        ) : isWarn ? (
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        )}
                        <span>{status.sublabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Uploaded Screenshot Preview */}
              {activeDetailRow.record.screenshot ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Uploaded Screenshot
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFullPhotoModal({
                          vehicle: activeDetailRow.displayVehicle,
                          src: activeDetailRow.record.screenshot!,
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-lime-700 dark:text-lime-300 hover:underline"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Open Large Photo</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFullPhotoModal({
                        vehicle: activeDetailRow.displayVehicle,
                        src: activeDetailRow.record.screenshot!,
                      })
                    }
                    className="block w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/70 p-2 hover:border-lime-500/50 transition-colors cursor-zoom-in"
                  >
                    <img
                      src={activeDetailRow.record.screenshot}
                      alt={`Screenshot for ${activeDetailRow.displayVehicle}`}
                      className="w-full max-h-[55vh] object-contain rounded-lg"
                    />
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                  No screenshot saved for this entry.
                </p>
              )}

              {canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      const targetKey = activeDetailRow.key;
                      const targetLabel = activeDetailRow.displayVehicle;
                      onConfirm(
                        `Delete all mParivahan document records for ${targetLabel}?`,
                        () => {
                          onDeleteDocRecord(targetKey);
                          setSelectedRowKey(null);
                          onNotice?.(`Deleted mParivahan record for ${targetLabel}.`);
                        }
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/80 dark:border-red-900/70 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Vehicle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModalForRow(activeDetailRow)}
                    className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-xs font-semibold text-[#0c1206]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Details</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Edit Vehicle Documents & RC Metadata Modal (Manager & Owner) */}
      <Modal
        open={Boolean(editRecordModal)}
        onClose={() => setEditRecordModal(null)}
        title={editRecordModal ? `Edit Documents — ${editRecordModal.vehicle}` : ''}
        maxWidthClass="max-w-lg"
      >
        {editRecordModal && (
          <form onSubmit={handleSaveEditedRecord} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vehicle Number
                </label>
                <input
                  type="text"
                  required
                  value={editRecordModal.vehicle}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, vehicle: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono uppercase text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  RC Status
                </label>
                <select
                  value={editRecordModal.rcStatus}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, rcStatus: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">Not Specified</option>
                  <option value="ACTIVE">Active</option>
                  <option value="NON-ACTIVE">Non-Active</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vehicle Class (e.g. Three Wheeler)
                </label>
                <input
                  type="text"
                  placeholder="Three Wheeler (Passenger)"
                  value={editRecordModal.vehicleClass}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, vehicleClass: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Fuel Type (e.g. LPG / CNG)
                </label>
                <input
                  type="text"
                  placeholder="LPG / CNG / PETROL"
                  value={editRecordModal.fuelType}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, fuelType: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm uppercase text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Registration Date (YYYY-MM-DD)
                </label>
                <input
                  type="date"
                  value={editRecordModal.registrationDate}
                  onChange={(e) =>
                    setEditRecordModal({
                      ...editRecordModal,
                      registrationDate: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2.5 max-h-[38vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Document Validity Dates (Fitness, Tax, Insurance, PUCC, Permit)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditRecordModal({
                      ...editRecordModal,
                      items: [
                        ...editRecordModal.items,
                        {
                          id: `${Date.now()}`,
                          docType: 'Fitness',
                          validUpto: new Date().toISOString().slice(0, 10),
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-lime-700 dark:text-lime-300 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Document</span>
                </button>
              </div>

              {editRecordModal.items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5"
                >
                  <input
                    type="text"
                    placeholder="Doc Type (e.g. Fitness)"
                    value={item.docType}
                    onChange={(e) => {
                      const next = [...editRecordModal.items];
                      next[idx] = { ...next[idx], docType: e.target.value };
                      setEditRecordModal({ ...editRecordModal, items: next });
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    placeholder="YYYY-MM-DD or LTT"
                    value={item.validUpto}
                    onChange={(e) => {
                      const next = [...editRecordModal.items];
                      next[idx] = { ...next[idx], validUpto: e.target.value };
                      setEditRecordModal({ ...editRecordModal, items: next });
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    aria-label="Remove item"
                    onClick={() => {
                      const next = editRecordModal.items.filter((_, i) => i !== idx);
                      setEditRecordModal({ ...editRecordModal, items: next });
                    }}
                    className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditRecordModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Full-Size Screenshot Lightbox */}
      <Modal
        open={Boolean(fullPhotoModal)}
        onClose={() => setFullPhotoModal(null)}
        title={fullPhotoModal ? `mParivahan Photo — ${fullPhotoModal.vehicle}` : ''}
        maxWidthClass="max-w-3xl"
      >
        {fullPhotoModal && (
          <div className="bg-slate-100 dark:bg-slate-950 rounded-xl p-2 border border-slate-200 dark:border-slate-800">
            <img
              src={fullPhotoModal.src}
              alt={`Full screenshot for ${fullPhotoModal.vehicle}`}
              className="w-full max-h-[78vh] object-contain rounded-lg"
            />
          </div>
        )}
      </Modal>

      {/* Fallback Vehicle Number Modal (when screenshot has blank Vehicle No) */}
      <Modal
        open={Boolean(pendingPlateModal)}
        onClose={() => setPendingPlateModal(null)}
        title="Enter Vehicle Number"
        maxWidthClass="max-w-sm"
      >
        {pendingPlateModal && (
          <form onSubmit={handleConfirmPendingPlate} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {pendingPlateModal.items.length} document item(s) extracted. Enter the full vehicle number to save:
            </p>
            <input
              type="text"
              autoFocus
              required
              value={pendingPlateModal.plateInput}
              onChange={(e) =>
                setPendingPlateModal({
                  ...pendingPlateModal,
                  plateInput: e.target.value,
                })
              }
              placeholder="e.g. WB16BG9234"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono uppercase text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPlateModal(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206]"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
