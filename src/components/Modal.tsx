import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { pushBackOverlay } from '../utils/appHistory';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-md',
}: ModalProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  if (open && !rendered) {
    setRendered(true);
    setClosing(false);
  }

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleKey);
    const releaseBackOverlay = pushBackOverlay(() => onCloseRef.current());
    return () => {
      window.removeEventListener('keydown', handleKey);
      releaseBackOverlay();
    };
  }, [open]);

  if (!rendered) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/72 p-4 will-change-[opacity] ${
        closing ? 'modal-backdrop-out pointer-events-none' : 'modal-backdrop-in'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
    >
      <div
        className={`glass-panel w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-2xl p-5 text-slate-900 dark:text-slate-100 will-change-[transform,opacity] ${
          closing ? 'modal-panel-out' : 'modal-panel-in'
        }`}
      >
        {title && (
          <div className="mb-4 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onCancel} title="Confirm Action" maxWidthClass="max-w-sm">
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
        {message}
      </p>
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            danger
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'glass-btn-accent text-[#0c1206]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

interface NoticeDialogProps {
  message: string | null;
  onClose: () => void;
}

export function NoticeDialog({ message, onClose }: NoticeDialogProps) {
  return (
    <Modal open={Boolean(message)} onClose={onClose} title="Notice" maxWidthClass="max-w-sm">
      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-5">
        {message}
      </p>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-semibold rounded-lg glass-btn-accent text-[#0c1206] transition-colors"
        >
          OK
        </button>
      </div>
    </Modal>
  );
}
