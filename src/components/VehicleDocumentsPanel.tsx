import React, { useMemo, useRef, useState } from 'react';
import {
  Car,
  Paperclip,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  X,
  Pencil,
  Trash2,
  Plus,
  Lock,
  Fuel,
  Calendar,
  Clock,
  ShieldCheck,
  ShieldAlert,
  HardDrive,
} from 'lucide-react';
import { fetchWithTimeout } from '../utils/networkGuard';
import { createIdempotencyKey } from '../utils/idempotency';
import type {
  AppState,
  VehicleDocRecord,
  VehicleDocumentItem,
} from '../types/fleet';
import { auth } from '../firebase';
import {
  fetchVehicleDocImageCloud,
  migrateLegacyDocImagesToLazyCloud,
} from '../services/fleetFirestore';
import { formatBytes } from '../utils/usageTracker';
import {
  MPARIVAHAN_STANDARD_DOCS,
  computeVehicleAge,
  formatDocDate,
  formatDocTypeFullLabel,
  formatVehiclePlate,
  getVehicleSummaryRows,
  isSafeImageDataUrl,
  normalizeDocTypeKey,
  normalizePlateKey,
  prepareDocImages,
  type DocStatusEval,
  type VehicleSummaryRow,
} from '../utils/docStatus';
import { getLocalDateStr } from '../data/seed';
import { Modal } from './Modal';
import { ModuleLogo } from './ModuleLogo';

interface VehicleDocumentsPanelProps {
  state: AppState;
  canEdit: boolean;
  paceMix?: number;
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
  vehicleAge?: string;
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
    clean.includes('NON-ACTIVE') ||
    clean.includes('NON ACTIVE') ||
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

function getStatusBadgeClasses(status: DocStatusEval): string {
  if (status.kind === 'expired') {
    return 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300';
  }
  if (status.kind === 'expiring') {
    return 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300';
  }
  if (status.kind === 'valid' || status.kind === 'lifetime') {
    return 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
  }
  return 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
}

function StatusIcon({ status }: { status: DocStatusEval }) {
  if (status.kind === 'expired') {
    return <XCircle className="h-3.5 w-3.5 shrink-0" />;
  }
  if (status.kind === 'expiring') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0" />;
  }
  return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />;
}

export function VehicleDocumentsPanel({
  state,
  canEdit,
  paceMix = 0,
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
  const [loadedImages, setLoadedImages] = useState<Record<string, string>>({});
  const [loadingImageKey, setLoadingImageKey] = useState<string | null>(null);
  const [imageLoadError, setImageLoadError] = useState<string | null>(null);
  const [migratingPhotos, setMigratingPhotos] = useState(false);
  const [pendingPlateModal, setPendingPlateModal] = useState<{
    plateInput: string;
    rcStatus?: string;
    vehicleClass?: string;
    fuelType?: string;
    vehicleAge?: string;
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
    vehicleAge: string;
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

  const legacyInlineEntries = useMemo(
    () =>
      Object.entries(state.docs || {}).filter(([, rec]) =>
        isSafeImageDataUrl(rec?.screenshot)
      ),
    [state.docs]
  );

  const legacyInlineBytes = useMemo(() => {
    const encoder = new TextEncoder();
    return legacyInlineEntries.reduce(
      (sum, [, rec]) => sum + encoder.encode(rec?.screenshot || '').length,
      0
    );
  }, [legacyInlineEntries]);

  const handleMigrateLegacyPhotos = async () => {
    if (!canEdit || migratingPhotos || legacyInlineEntries.length === 0) return;
    setMigratingPhotos(true);
    setErrorMsg(null);
    try {
      const result = await migrateLegacyDocImagesToLazyCloud(state.docs || {});
      if (result.migrated > 0) {
        onNotice?.(
          `Moved ${result.migrated} photo${result.migrated === 1 ? '' : 's'} (${formatBytes(
            result.savedBytes
          )}) to lazy storage. Original quality preserved.`
        );
      } else {
        onNotice?.('No inline photos needed migration.');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not move photos to lazy storage. Please try again.';
      setErrorMsg(msg);
    } finally {
      setMigratingPhotos(false);
    }
  };

  const handleLoadSavedPhoto = async (row: VehicleSummaryRow) => {
    if (loadingImageKey === row.key) return;
    setLoadingImageKey(row.key);
    setImageLoadError(null);
    try {
      const dataUrl = await fetchVehicleDocImageCloud(row.key);
      if (dataUrl && isSafeImageDataUrl(dataUrl)) {
        setLoadedImages((prev) => ({ ...prev, [row.key]: dataUrl }));
      } else {
        setImageLoadError('Photo could not be found in storage.');
      }
    } catch {
      setImageLoadError('Failed to load photo. Check connection and try again.');
    } finally {
      setLoadingImageKey((prev) => (prev === row.key ? null : prev));
    }
  };

  const saveMergedRecord = (
    exactPlate: string,
    incomingItems: VehicleDocumentItem[],
    thumbDataUrl: string,
    meta: {
      rcStatus?: string;
      vehicleClass?: string;
      fuelType?: string;
      vehicleAge?: string;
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

    const resolvedRegDate = meta.registrationDate || existingRecord?.registrationDate;
    const resolvedAge =
      meta.vehicleAge ||
      existingRecord?.vehicleAge ||
      computeVehicleAge(resolvedRegDate) ||
      undefined;

    const hasNewThumb = Boolean(thumbDataUrl && isSafeImageDataUrl(thumbDataUrl));
    const newThumbBytes = hasNewThumb
      ? new TextEncoder().encode(thumbDataUrl).length
      : undefined;

    const record: VehicleDocRecord = {
      vehicle: exactPlate,
      detectedNumber: exactPlate,
      rcStatus: normalizeRcStatus(meta.rcStatus) || existingRecord?.rcStatus,
      vehicleClass: meta.vehicleClass || existingRecord?.vehicleClass,
      fuelType: meta.fuelType ? meta.fuelType.toUpperCase() : existingRecord?.fuelType,
      vehicleAge: resolvedAge,
      registrationDate: resolvedRegDate,
      updatedAt: getLocalDateStr(),
      screenshot: hasNewThumb ? thumbDataUrl : existingRecord?.screenshot,
      hasImage: hasNewThumb ? true : existingRecord?.hasImage,
      imageByteSize: hasNewThumb ? newThumbBytes : existingRecord?.imageByteSize,
      items: Array.from(mergedItemsMap.values()),
    };

    if (hasNewThumb) {
      setLoadedImages((prev) => ({ ...prev, [recordKey]: thumbDataUrl }));
    }

    onSaveDocRecord(recordKey, record, actionKind);
    return recordKey;
  };

  const handleUploadClick = () => {
    if (!canEdit) return;
    setErrorMsg(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEdit) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setAnalyzing(true);
    setErrorMsg(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Please sign in with Google to scan documents.');
      }
      const idToken = await currentUser.getIdToken();

      const { ocrDataUrl, thumbDataUrl } = await prepareDocImages(file);
      const mimeMatch = ocrDataUrl.match(/^data:([^;]+);base64,/);
      const resolvedMime = mimeMatch?.[1] || file.type || 'image/jpeg';

      const idempotencyKey = createIdempotencyKey('docscan');
      const response = await fetchWithTimeout('/api/analyze-vehicle-doc', {
        method: 'POST',
        timeoutMs: 45_000,
        retries: 1,
        idempotencyKey,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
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
      const cleanVehicleAge =
        payload.vehicleAge?.trim() || computeVehicleAge(cleanRegDate) || undefined;
      const exactPlate = payload.detectedVehicleNumber
        ? formatVehiclePlate(payload.detectedVehicleNumber)
        : '';

      if (
        rawDocs.length === 0 &&
        !exactPlate &&
        !cleanRegDate &&
        !cleanVehicleAge &&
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
                validUpto: cleanRegDate || getLocalDateStr(),
                rawText: 'RC Details',
              },
            ];

      if (!exactPlate) {
        setPendingPlateModal({
          plateInput: '',
          rcStatus: cleanRcStatus || undefined,
          vehicleClass: cleanVehicleClass,
          fuelType: cleanFuelType,
          vehicleAge: cleanVehicleAge,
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
          vehicleAge: cleanVehicleAge,
          registrationDate: cleanRegDate,
        },
        'scan'
      );
      setSelectedRowKey(savedKey);
      onNotice?.(`Verified & saved mParivahan details for ${exactPlate}.`);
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
        vehicleAge: pendingPlateModal.vehicleAge,
        registrationDate: pendingPlateModal.registrationDate,
      },
      'scan'
    );
    setPendingPlateModal(null);
    setSelectedRowKey(savedKey);
    onNotice?.(`Verified & saved mParivahan details for ${exactPlate}.`);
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

    const cleanRegDate = editRecordModal.registrationDate.trim() || undefined;
    const cleanAge =
      editRecordModal.vehicleAge.trim() ||
      computeVehicleAge(cleanRegDate) ||
      undefined;

    onSaveDocRecord(
      editRecordModal.recordKey,
      {
        ...existing,
        vehicle: cleanVehicle,
        detectedNumber: cleanVehicle,
        rcStatus: normalizeRcStatus(editRecordModal.rcStatus) || undefined,
        vehicleClass: editRecordModal.vehicleClass.trim() || undefined,
        fuelType: editRecordModal.fuelType.trim().toUpperCase() || undefined,
        vehicleAge: cleanAge,
        registrationDate: cleanRegDate,
        updatedAt: getLocalDateStr(),
        items: cleanItems,
      },
      'edit'
    );
    setEditRecordModal(null);
    onNotice?.(`Updated mParivahan documents for ${cleanVehicle}.`);
  };

  const openEditModalForRow = (row: VehicleSummaryRow) => {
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
      vehicleAge:
        row.record.vehicleAge || computeVehicleAge(row.record.registrationDate) || '',
      registrationDate: row.record.registrationDate || '',
      items: mergedItems,
    });
    setSelectedRowKey(null);
  };

  return (
    <div className="space-y-5">
      {/* Deep Green Glass Hero Header: mParivahan + Upload Photo */}
      <div className="glass-hero card-stagger-in rounded-2xl p-5 sm:p-6 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <ModuleLogo variant="docs" size="md" paceMix={paceMix} />
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-white">
              mParivahan
            </h3>
            <p className="text-xs text-lime-100/75 truncate">
              {vehicleRows.length > 0
                ? `${vehicleRows.length} vehicle RC${vehicleRows.length === 1 ? '' : 's'} tracked`
                : 'Scan virtual RC & document expiry dates'}
            </p>
          </div>
        </div>

        {canEdit && (
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
          />
        )}

        {canEdit ? (
          <button
            type="button"
            onClick={handleUploadClick}
            disabled={analyzing}
            title="Attach"
            aria-label="Add attachment"
            className="glass-btn-accent inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#0c1206] disabled:opacity-60 cursor-pointer shrink-0"
          >
            {analyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Paperclip className="h-5 w-5 -rotate-45" />
            )}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-lime-100/90">
            <Lock className="h-3.5 w-3.5" />
            <span>View Only</span>
          </span>
        )}
      </div>

      <section
        className="glass-panel card-stagger-in rounded-2xl p-5 sm:p-6 space-y-5"
        style={{ animationDelay: '60ms' }}
      >
        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Owner-only One-Tap Migration for Legacy Inline Photos */}
        {canEdit && legacyInlineEntries.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <HardDrive className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {legacyInlineEntries.length} existing photo
                  {legacyInlineEntries.length === 1 ? '' : 's'} stored inside live startup data (
                  <span className="font-mono tabular-nums">{formatBytes(legacyInlineBytes)}</span>)
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800/85 dark:text-amber-200/75">
                  Move them to separate lazy storage without re-compressing — quality stays identical forever and app startup stays light.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleMigrateLegacyPhotos}
              disabled={migratingPhotos}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100 hover:bg-amber-500/30 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {migratingPhotos ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Moving…</span>
                </>
              ) : (
                <span>Move to Lazy Storage</span>
              )}
            </button>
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
              placeholder="Search your vehicle number"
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

      {/* Compact Vehicle List (Vehicle Number on Left, Status on Right — click for full details) */}
      {vehicleRows.length > 0 ? (
        filteredVehicleRows.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-b border-slate-200/80 dark:border-slate-700/80">
                  <th className="py-3 px-4 text-left font-semibold">
                    Vehicle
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
                        setImageLoadError(null);
                        setSelectedRowKey(row.key);
                        onInspectVehicle?.(row.displayVehicle, row.allEvaluated.length);
                      }}
                      className={`cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        isExpired ? 'border-b-2 border-b-rose-500/75' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 align-middle">
                        <div className="inline-flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-950 dark:text-white">
                            {row.displayVehicle}
                          </span>
                          {(row.record.hasImage || isSafeImageDataUrl(row.record.screenshot)) && (
                            <Paperclip
                              className="h-3.5 w-3.5 -rotate-45 text-emerald-600 dark:text-lime-400 shrink-0"
                              aria-label="Has attachment"
                            />
                          )}
                        </div>
                      </td>
                      <td className={`py-3.5 px-4 text-right align-middle ${statusTextColor}`}>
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
                              {isExpired
                                ? 'Expired'
                                : isWarning
                                ? 'Expiring Soon'
                                : 'Good Condition'}
                            </span>
                          </span>
                          {(isExpired || isWarning) && (
                            <span className="mt-0.5 text-[11px] font-medium opacity-90">
                              {primaryItem.docType}
                              {isExpired
                                ? ` · ${Math.abs(primaryStatus.daysDiff)}d ago`
                                : primaryStatus.daysDiff === 0
                                ? ' · Today'
                                : ` · ${primaryStatus.daysDiff}d left`}
                              {extraUrgentCount > 0 ? ` (+${extraUrgentCount})` : ''}
                            </span>
                          )}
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
          {canEdit
            ? 'Tap the pin icon to scan mParivahan vehicle details.'
            : 'No vehicle documents available yet.'}
        </div>
      )}
      </section>

      {/* Full Virtual RC Detail Modal (Opens when tapping any vehicle row or after upload) */}
      <Modal
        open={Boolean(activeDetailRow)}
        onClose={() => {
          setImageLoadError(null);
          setSelectedRowKey(null);
        }}
        title={activeDetailRow ? `mParivahan — ${activeDetailRow.displayVehicle}` : ''}
        maxWidthClass="max-w-xl"
      >
        {activeDetailRow && (() => {
          const rcStat = normalizeRcStatus(activeDetailRow.record.rcStatus);
          const isRcInactive = rcStat === 'NON-ACTIVE';
          const resolvedAge =
            activeDetailRow.record.vehicleAge ||
            computeVehicleAge(activeDetailRow.record.registrationDate) ||
            'Not Listed';

          const evaluatedByKey = new Map<
            string,
            { item: VehicleDocumentItem; status: DocStatusEval }
          >();
          const extraEvaluated: Array<{
            item: VehicleDocumentItem;
            status: DocStatusEval;
          }> = [];

          for (const entry of activeDetailRow.allEvaluated) {
            const k = normalizeDocTypeKey(entry.item.docType);
            if (
              MPARIVAHAN_STANDARD_DOCS.some((std) => std.key === k) &&
              !evaluatedByKey.has(k)
            ) {
              evaluatedByKey.set(k, entry);
            } else {
              extraEvaluated.push(entry);
            }
          }

          return (
            <div className="space-y-4">
              {/* Top Metadata: Vehicle Number + Status + Class + Fuel */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/85 dark:bg-slate-950/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Vehicle Number
                    </span>
                    <span className="font-mono text-base font-bold text-slate-950 dark:text-white">
                      {activeDetailRow.displayVehicle}
                    </span>
                  </div>
                  {rcStat && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${
                        isRcInactive
                          ? 'border border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {isRcInactive ? (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      <span>{isRcInactive ? 'NON-ACTIVE' : 'ACTIVE'}</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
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
                    <div className="mt-0.5 text-xs font-semibold text-lime-800 dark:text-lime-300">
                      {activeDetailRow.record.fuelType || 'Not Listed'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Exact 7 Mandatory mParivahan Rows */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {/* 1. Vehicle Age */}
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    Vehicle Age
                  </span>
                  <span className="font-semibold text-slate-950 dark:text-white text-right">
                    {resolvedAge}
                  </span>
                </div>

                {/* 2. Registration Date */}
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    Registration Date
                  </span>
                  <span className="font-mono font-semibold text-slate-950 dark:text-white text-right">
                    {activeDetailRow.record.registrationDate
                      ? formatDocDate(activeDetailRow.record.registrationDate)
                      : 'Not Listed'}
                  </span>
                </div>

                {/* 3–7. Fitness, Tax, Insurance, PUCC, Permit */}
                {MPARIVAHAN_STANDARD_DOCS.map((std) => {
                  const found = evaluatedByKey.get(std.key);
                  if (!found) {
                    return (
                      <div
                        key={std.key}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {std.fullLabel}
                        </span>
                        <span className="text-xs font-mono text-slate-400">
                          Not Listed
                        </span>
                      </div>
                    );
                  }

                  const { status } = found;
                  return (
                    <div
                      key={std.key}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm ${
                        status.kind === 'expired'
                          ? 'bg-rose-500/[0.04]'
                          : status.kind === 'expiring'
                          ? 'bg-amber-500/[0.05]'
                          : ''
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
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(
                          status
                        )}`}
                      >
                        <StatusIcon status={status} />
                        <span>{status.sublabel}</span>
                      </span>
                    </div>
                  );
                })}

                {extraEvaluated.map(({ item, status }) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatDocTypeFullLabel(item.docType)}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {status.formattedDate}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(
                        status
                      )}`}
                    >
                      <StatusIcon status={status} />
                      <span>{status.sublabel}</span>
                    </span>
                  </div>
                ))}
              </div>

              {/* Uploaded Screenshot Preview (On-Demand Lazy Load) */}
              {(() => {
                const activeImageSrc = isSafeImageDataUrl(activeDetailRow.record.screenshot)
                  ? activeDetailRow.record.screenshot!
                  : loadedImages[activeDetailRow.key];

                if (activeImageSrc && isSafeImageDataUrl(activeImageSrc)) {
                  return (
                    <div className="space-y-2">
                      {canEdit && (
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={handleUploadClick}
                            disabled={analyzing}
                            title="Change attachment"
                            aria-label="Change attachment"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-lime-400 hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
                          >
                            {analyzing ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Paperclip className="h-3.5 w-3.5 -rotate-45" />
                            )}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setFullPhotoModal({
                            vehicle: activeDetailRow.displayVehicle,
                            src: activeImageSrc,
                          })
                        }
                        className="block w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/70 p-2 hover:border-emerald-500/50 transition-colors cursor-zoom-in"
                      >
                        <img
                          src={activeImageSrc}
                          alt={`Screenshot for ${activeDetailRow.displayVehicle}`}
                          className="w-full max-h-[50vh] object-contain rounded-lg"
                        />
                      </button>
                    </div>
                  );
                }

                if (activeDetailRow.record.hasImage) {
                  const isLoadingThis = loadingImageKey === activeDetailRow.key;
                  const sizeLabel = activeDetailRow.record.imageByteSize
                    ? formatBytes(activeDetailRow.record.imageByteSize)
                    : null;
                  return (
                    <div className="rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/[0.06] p-4 flex flex-col items-center gap-2">
                      <button
                        type="button"
                        disabled={isLoadingThis}
                        onClick={() => handleLoadSavedPhoto(activeDetailRow)}
                        title="View attachment"
                        aria-label="View attachment"
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-700 dark:text-lime-400 hover:bg-emerald-500/25 transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {isLoadingThis ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <Paperclip className="h-4 w-4 -rotate-45" />
                            {sizeLabel && <span className="font-mono text-[11px]">{sizeLabel}</span>}
                          </>
                        )}
                      </button>
                      {imageLoadError && (
                        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          {imageLoadError}
                        </p>
                      )}
                    </div>
                  );
                }

                if (canEdit) {
                  return (
                    <div className="flex justify-center py-2">
                      <button
                        type="button"
                        onClick={handleUploadClick}
                        disabled={analyzing}
                        title="Attach"
                        aria-label="Add attachment"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-emerald-500/10 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-lime-300 disabled:opacity-60 cursor-pointer"
                      >
                        {analyzing ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Paperclip className="h-4 w-4 -rotate-45" />
                        )}
                      </button>
                    </div>
                  );
                }

                return (
                  <p className="text-xs text-slate-400 text-center py-2">
                    —
                  </p>
                );
              })()}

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
                          setLoadedImages((prev) => {
                            if (!(targetKey in prev)) return prev;
                            const next = { ...prev };
                            delete next[targetKey];
                            return next;
                          });
                          setSelectedRowKey(null);
                          onNotice?.(`Deleted mParivahan record for ${targetLabel}.`);
                        }
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/80 dark:border-red-900/70 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Vehicle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModalForRow(activeDetailRow)}
                    className="inline-flex items-center gap-1.5 rounded-lg glass-btn-accent px-4 py-2 text-xs font-semibold text-[#0c1206] cursor-pointer"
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

      {/* Edit Vehicle Documents & Virtual RC Modal */}
      <Modal
        open={canEdit && Boolean(editRecordModal)}
        onClose={() => setEditRecordModal(null)}
        title={editRecordModal ? `Edit Virtual RC — ${editRecordModal.vehicle}` : ''}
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
                  Vehicle Status
                </label>
                <select
                  value={editRecordModal.rcStatus}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, rcStatus: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">Not Specified</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="NON-ACTIVE">NON-ACTIVE</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vehicle Class
                </label>
                <input
                  type="text"
                  placeholder="Three Wheeler (Passenger) (3WT)"
                  value={editRecordModal.vehicleClass}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, vehicleClass: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Fuel Type
                </label>
                <input
                  type="text"
                  placeholder="LPG ONLY / CNG / EV / PETROL"
                  value={editRecordModal.fuelType}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, fuelType: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm uppercase text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vehicle Age
                </label>
                <input
                  type="text"
                  placeholder="1 Years & 1 months"
                  value={editRecordModal.vehicleAge}
                  onChange={(e) =>
                    setEditRecordModal({ ...editRecordModal, vehicleAge: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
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

            <div className="space-y-2.5 max-h-[36vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Validity Dates (Fitness, Tax, Insurance, PUCC, Permit)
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
                          validUpto: getLocalDateStr(),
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
        {fullPhotoModal && isSafeImageDataUrl(fullPhotoModal.src) && (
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
              placeholder="Enter vehicle number"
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
    </div>
  );
}
