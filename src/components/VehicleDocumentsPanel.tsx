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
} from 'lucide-react';
import type {
  AppState,
  VehicleDocRecord,
  VehicleDocumentItem,
} from '../types/fleet';
import {
  formatVehiclePlate,
  getVehicleSummaryRows,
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
  registrationDate?: string;
  vehicleClass?: string;
  documents?: Array<{
    docType: string;
    validUpto: string;
    rawText?: string;
  }>;
  error?: string;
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
    vehicleClass?: string;
    registrationDate?: string;
    screenshot: string;
    items: VehicleDocumentItem[];
  } | null>(null);
  const [editRecordModal, setEditRecordModal] = useState<{
    recordKey: string;
    vehicle: string;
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
        row.displayVehicle.toLowerCase().includes(lowerQ)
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
    vehicleClass?: string,
    registrationDate?: string,
    actionKind: 'scan' | 'edit' = 'scan'
  ) => {
    const normalizedKey = normalizePlateKey(exactPlate) || exactPlate;
    const existingEntry = Object.entries(state.docs || {}).find(
      ([k, rec]) =>
        normalizePlateKey(rec.detectedNumber || rec.vehicle || k) === normalizedKey
    );
    const recordKey = existingEntry ? existingEntry[0] : normalizedKey;
    const existingRecord = existingEntry?.[1];

    const mergedItemsMap = new Map<string, VehicleDocumentItem>();
    for (const prevItem of existingRecord?.items || []) {
      mergedItemsMap.set((prevItem.docType || 'Document').toLowerCase(), prevItem);
    }
    for (const nextItem of incomingItems) {
      mergedItemsMap.set((nextItem.docType || 'Document').toLowerCase(), nextItem);
    }

    const record: VehicleDocRecord = {
      vehicle: exactPlate,
      detectedNumber: exactPlate,
      vehicleClass: vehicleClass || existingRecord?.vehicleClass,
      registrationDate: registrationDate || existingRecord?.registrationDate,
      updatedAt: new Date().toISOString().slice(0, 10),
      screenshot: thumbDataUrl,
      items: Array.from(mergedItemsMap.values()),
    };

    onSaveDocRecord(recordKey, record, actionKind);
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
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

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
      if (rawDocs.length === 0) {
        throw new Error(
          'No expiry dates were found in this screenshot. Try a clearer document screenshot.'
        );
      }

      const incomingItems: VehicleDocumentItem[] = rawDocs.map((doc, idx) => ({
        id: `${Date.now()}-${idx}`,
        docType: (doc.docType || 'Document').trim(),
        validUpto: (doc.validUpto || doc.rawText || '').trim(),
        rawText: doc.rawText?.trim(),
      }));

      const exactPlate = payload.detectedVehicleNumber
        ? formatVehiclePlate(payload.detectedVehicleNumber)
        : '';

      if (!exactPlate) {
        setPendingPlateModal({
          plateInput: '',
          vehicleClass: payload.vehicleClass?.trim() || undefined,
          registrationDate: payload.registrationDate?.trim() || undefined,
          screenshot: thumbDataUrl,
          items: incomingItems,
        });
        return;
      }

      saveMergedRecord(
        exactPlate,
        incomingItems,
        thumbDataUrl,
        payload.vehicleClass?.trim() || undefined,
        payload.registrationDate?.trim() || undefined
      );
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
    saveMergedRecord(
      exactPlate,
      pendingPlateModal.items,
      pendingPlateModal.screenshot,
      pendingPlateModal.vehicleClass,
      pendingPlateModal.registrationDate
    );
    setPendingPlateModal(null);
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
        updatedAt: new Date().toISOString().slice(0, 10),
        items: cleanItems,
      },
      'edit'
    );
    setEditRecordModal(null);
    onNotice?.(`Updated mParivahan documents for ${cleanVehicle}.`);
  };

  return (
    <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Header: Car icon + mParivahan + Upload Screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300 border border-teal-500/25">
            <Car className="h-5 w-5" />
          </div>
          <h3 className="text-base font-bold text-slate-950 dark:text-white">
            mParivahan
          </h3>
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

      {/* Vehicle Search Bar directly below mParivahan header */}
      {vehicleRows.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vehicle number (e.g. WB16, 9234)"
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

      {/* Minimal 2-Column List: Vehicle Number & Status */}
      {vehicleRows.length > 0 ? (
        filteredVehicleRows.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-b border-slate-200/80 dark:border-slate-700/80">
                  <th className="py-3 px-4 text-left font-semibold">
                    Vehicle Number
                  </th>
                  <th className="py-3 px-4 text-right font-semibold">
                    Status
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
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-mono font-bold text-slate-950 dark:text-white">
                            {row.displayVehicle}
                          </span>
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
                      <td className={`py-3.5 px-4 text-right ${statusTextColor}`}>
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
                              : 'Active'}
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

      {/* Vehicle Document Breakdown Modal (on clicking a vehicle row) */}
      <Modal
        open={Boolean(activeDetailRow)}
        onClose={() => setSelectedRowKey(null)}
        title={activeDetailRow ? activeDetailRow.displayVehicle : ''}
        maxWidthClass="max-w-lg"
      >
        {activeDetailRow && (
          <div className="space-y-4">
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {activeDetailRow.allEvaluated.map(({ item, status }) => {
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
                        {item.docType}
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
                  onClick={() => {
                    setEditRecordModal({
                      recordKey: activeDetailRow.key,
                      vehicle: activeDetailRow.displayVehicle,
                      items: activeDetailRow.record.items.map((item) => ({ ...item })),
                    });
                    setSelectedRowKey(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-xs font-semibold text-[#0c1206]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Details</span>
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Vehicle Documents Modal (Manager & Owner) */}
      <Modal
        open={Boolean(editRecordModal)}
        onClose={() => setEditRecordModal(null)}
        title={editRecordModal ? `Edit Documents — ${editRecordModal.vehicle}` : ''}
        maxWidthClass="max-w-lg"
      >
        {editRecordModal && (
          <form onSubmit={handleSaveEditedRecord} className="space-y-4">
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

            <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Document Expiry Items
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

      {/* Full-Size Screenshot Lightbox for Cross-Checking */}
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
              {pendingPlateModal.items.length} document dates extracted. Vehicle number was blank in the screenshot — enter the full vehicle number to save:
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
