import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { AppState } from '../types/fleet';
import { formatCurrency } from '../data/seed';

interface QuickEntryViewProps {
  state: AppState;
  isAdmin: boolean;
  onSubmitEntry: (dateStr: string, vehicle: string, amount: number) => boolean;
  onNotice: (msg: string) => void;
}

export function QuickEntryView({
  state,
  isAdmin,
  onSubmitEntry,
  onNotice,
}: QuickEntryViewProps) {
  const todayStr = (() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  })();

  const qf = state.qf || { v: ['4532', '8087', '9996', 'Rohit'], a: [200, 380, 400, 450] };

  const [date, setDate] = useState(todayStr);
  const [selectedVeh, setSelectedVeh] = useState<string>('');
  const [selectedPreset, setSelectedPreset] = useState<number | 'other' | null>(null);
  const [customAmount, setCustomAmount] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      onNotice('Select a date.');
      return;
    }
    if (!selectedVeh) {
      onNotice('Select a vehicle or driver.');
      return;
    }
    if (selectedPreset === null) {
      onNotice('Select an amount.');
      return;
    }

    const amount = selectedPreset === 'other' ? Number(customAmount) : selectedPreset;
    if (!amount || Number.isNaN(amount) || amount <= 0) {
      onNotice('Enter a valid amount.');
      return;
    }

    const ok = onSubmitEntry(date, selectedVeh, amount);
    if (!ok && !isAdmin) {
      onNotice('An entry already exists for this vehicle on this date. Only admin can change it.');
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="glass-panel rounded-2xl p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Quick Entry
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Entry is logged to the selected date. After submitting, only an admin can edit or overwrite an existing cell.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="glass-panel rounded-2xl p-5 space-y-6"
      >
        <div>
          <label
            htmlFor="quick-date"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2"
          >
            Entry Date
          </label>
          <input
            id="quick-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
            Vehicle / Driver
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {qf.v.map((v) => {
              const active = selectedVeh === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedVeh(v)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-3 text-sm font-semibold transition-colors min-h-[44px] ${
                    active
                      ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {active && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  <span className="truncate">{v}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
            Amount (Rs)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {qf.a.map((amt) => {
              const active = selectedPreset === amt;
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSelectedPreset(amt)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-3 text-sm font-mono font-semibold tabular-nums transition-colors min-h-[44px] ${
                    active
                      ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Rs {formatCurrency(amt)}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedPreset('other')}
              className={`px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                selectedPreset === 'other'
                  ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Other Amount
            </button>
            <input
              type="number"
              min="1"
              placeholder="Custom Rs"
              value={customAmount}
              onFocus={() => setSelectedPreset('other')}
              onChange={(e) => {
                setSelectedPreset('other');
                setCustomAmount(e.target.value);
              }}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-lime-500 focus:outline-none min-h-[44px]"
            />
          </div>
        </div>

        <button
          type="submit"
          className="glass-btn-accent w-full rounded-xl py-3 px-4 text-sm font-semibold text-[#0c1206] min-h-[46px]"
        >
          Submit Entry
        </button>
      </form>
    </div>
  );
}
