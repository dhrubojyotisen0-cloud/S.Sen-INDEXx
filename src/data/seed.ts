import type { AppState } from '../types/fleet';

export const STORAGE_KEY = 'gh1';

interface ImportMonth {
  v: string[];
  r: string;
}

const IMP: Record<string, ImportMonth> = {
  '2026-01': {
    v: ['9996', '4532', '8087', '3688'],
    r: '1:,400,400,100;2:350,400,400,100;3:250,400,400,;4:200,200,400,;5:350,400,400,200;6:500,400,400,;7:290,400,400,200;8:280,400,400,;9:420,400,200,;10:200,400,400,300;11:200,,400,;12:350,400,400,100;13:350,400,350,100;14:300,400,400,100;15:350,400,400,100;16:200,400,400,100;17:160,200,400,100;18:,,400,;19:350,400,400,100;20:350,400,400,100;21:350,,400,100;22:,400,400,100;23:,400,400,100;24:200,400,400,100;25:200,400,400,;26:,,400,100;27:350,400,400,100;28:350,400,400,100;29:350,400,400,100;31:200,400,400,100',
  },
  '2026-03': {
    v: ['Other', '3688', '4532', '8087', '9996'],
    r: '1:,,400,400,;2:350,100,400,400,;3:,,,200,;4:,,,400,;5:200,100,400,400,;6:,100,400,400,250;7:,100,400,400,350;8:400,,400,,200;9:,100,400,400,350;10:,,200,200,300;11:,200,400,400,300;12:,100,400,400,300;13:,,400,400,300;14:300,200,400,400,;16:,,400,400,;17:100,,,,;18:,,400,400,;19:,,400,400,;20:,,400,400,;21:,,400,400,;22:,,400,400,;23:,,400,200,;24:,,200,200,;26:200,,400,400,;27:200,,200,,300;28:,,400,400,400;29:200,,,400,;30:200,,300,,400;31:,,400,400,400',
  },
  '2026-04': {
    v: ['Other', '3688', '4532', '8087', '9996'],
    r: '1:,250,200,400,400;2:,100,400,400,300;3:,,400,400,350;4:,,400,400,350;5:,,,400,;6:,,,,350;7:,,400,400,200;8:,100,400,400,400;9:,,400,400,350;10:,100,400,400,350;11:,,400,400,350;12:,,,400,200;13:,100,400,400,350;14:,,400,400,400;15:,,400,400,150;16:,,400,,;17:,200,,400,350;18:,100,400,400,350;19:,,,400,;20:10,100,,200,350;21:,,400,200,350;22:,100,400,400,350;23:,,400,400,350;24:,,400,400,350;25:,200,400,400,200;26:,,400,400,;27:,,400,400,350;28:,,300,400,350;30:,,400,400,350',
  },
  '2026-05': {
    v: ['Other', '4532', '8087', '9996'],
    r: '1:10,400,300,350;2:,200,,300;5:,300,400,;6:,400,400,250;7:,200,400,350;8:,400,400,350;9:,400,400,250;10:,400,400,;11:,400,400,;12:5,400,400,350;13:,400,400,350;14:,400,400,350;15:,400,,350;16:,400,400,350;17:,,400,;18:,,400,350;19:,400,,100;20:,400,400,;21:,400,,350;22:,400,400,350;23:,400,400,350;24:,400,400,;25:,,400,350;26:,500,400,350;27:,400,400,350;28:,300,,;29:,400,400,400;30:,400,400,400;31:,400,400,',
  },
  '2026-06': {
    v: ['Other', '4532', '8087', '9996'],
    r: '1:1,400,,400;2:,400,,;3:,400,400,450;4:,400,200,;5:,,400,170;6:,400,400,;7:,,400,;8:,400,400,400;9:,400,400,350;10:,400,400,550;11:,400,400,;12:,400,,350;13:,400,400,350;14:,400,400,;15:,200,400,350;16:,400,400,350;17:,,400,550;18:,400,,;19:,200,400,350;20:,,400,350;21:,400,400,;22:,300,400,350;23:,400,400,350;24:,400,200,350;25:,400,400,350;26:,400,400,350;27:,400,400,350;28:,400,400,;29:,,400,350;30:,400,400,350',
  },
  '2026-07': {
    v: ['Other', '4532', '8087', '9996'],
    r: '1:,400,,350;2:,400,400,350;3:,400,400,350;4:,400,400,350;5:,,400,;6:,400,400,350;7:,,400,350;8:,400,400,350;9:,400,,350;10:,400,400,;11:,400,400,350;12:1,,,;13:,400,400,;14:,400,400,350;15:,400,400,350;16:,200,400,350;17:,400,400,350;18:,400,400,350;19:,400,400,;20:,400,,350;21:,400,,350;22:,400,,350;23:,400,400,350;24:,400,300,350;25:,400,400,350;26:,,400,;27:,400,400,;28:,400,400,350;29:,400,200,350;30:,400,,350;31:,400,,350',
  },
  '2026-08': {
    v: ['Other', '4532', '8087', '9996'],
    r: '1:1,400,400,350;2:,,400,;3:,200,400,220;4:,400,400,350;5:,400,400,350;6:,400,,350;7:,400,400,380;8:,450,450,380;9:,,450,;10:,200,450,380;11:,400,450,380;12:,450,450,380;13:,450,,380;14:,450,450,380;15:1,400,,;16:,,200,;17:,400,200,380;18:,450,400,380;19:,450,400,380;20:,450,,;21:,400,,380;22:,400,400,380;23:,,400,;24:,400,400,350;25:,400,400,380;26:,400,,380;27:,200,,380;28:,400,,380;29:,450,400,380;30:,,450,;31:,400,450,380',
  },
  '2026-09': {
    v: ['Other', '4532', '8087', '9996'],
    r: '1:,200,200,;2:,400,400,380;3:,400,400,380;4:,400,,380;5:,400,400,380;6:,200,400,;7:,450,,380;8:,400,400,380;9:,400,400,380;10:,450,400,380;11:,400,400,380;12:,400,400,380;13:,,200,;14:,400,300,380;15:,400,400,380;16:,400,400,380;17:,400,400,190;18:,400,200,380;19:,400,400,380;20:,400,300,;21:,200,400,380;22:,200,400,380;23:,400,400,380;24:,450,400,380;25:,450,400,380;26:,400,400,380;27:,450,400,;28:,450,400,380;29:,450,400,380;30:1,450,400,200',
  },
  '2026-10': {
    v: ['Other', '4532', '8087', '9996'],
    r: '1:,400,,380;2:,450,400,380;3:,450,,380;4:,450,400,;5:,400,300,;6:,200,400,380;7:,450,400,350;8:,,400,350;9:,450,200,330;10:,400,400,;11:,400,400,230;12:,200,400,350;13:,400,400,350;14:,,400,250;15:,400,200,250;16:,400,400,350;17:,400,400,;18:,400,400,;19:,,400,;20:,400,200,;21:,200,400,;22:,400,400,350;23:,400,400,350;24:,400,,;25:1,,,;26:,400,400,350;27:,400,400,350;28:,400,400,350;29:,400,200,350;30:,400,100,350;31:,400,400,350',
  },
};

const IMP2: Record<string, ImportMonth> = {
  '2026-02': {
    v: ['Other', '3688', '4532', '8087', '9996'],
    r: '1:200,,200,400,;2:,100,400,400,350;3:,,400,400,350;4:,100,400,200,350;5:400,100,400,,350;6:,100,400,400,350;7:200,100,400,400,;8:200,,,400,200;9:,100,400,400,350;10:100,100,400,400,250;11:,,400,400,350;12:,200,400,400,;13:,100,400,400,350;14:,,400,400,350;15:,200,,200,200;16:,100,400,400,350;17:50,100,,400,350;18:,,,,350;19:400,,400,400,;20:,,400,400,;21:,200,400,400,;22:,100,,400,50;23:,100,400,,;24:,,400,400,350;25:,100,400,400,350;26:400,100,400,,350;27:,100,400,400,350;28:350,100,400,400,',
  },
};

export function createSeedState(): AppState {
  return {
    target: 30000,
    veh: [
      { n: '4532', e: 400 },
      { n: '8087', e: 400 },
      { n: '9996', e: 350 },
    ],
    inc: {},
    mt: [
      { v: '8087', d: '2026-06-01', p: 8233, c: 13250, b: 'Motul', l: 5000, g: 'Pobir', k: 0, y: 'No', ph: '' },
      { v: '4532', d: '2026-06-07', p: 23596, c: 28691, b: 'Performance', l: 5000, g: 'Pobir', k: 0, y: 'No', ph: '' },
      { v: '4532', d: '2026-08-16', p: 28691, c: 34318, b: 'Performance', l: 5000, g: 'Pobir', k: 0, y: 'Yes', ph: '' },
      { v: '8087', d: '2026-09-20', p: 13250, c: 18803, b: 'Motul', l: 5000, g: 'Pobir', k: 0, y: 'Yes', ph: '' },
    ],
    dr: { SONJOY: [], ARUN: [] },
    docs: {},
    qf: {
      v: ['4532', '8087', '9996', 'Rohit'],
      a: [200, 380, 400, 450],
    },
    set: { theme: 'dark', fs: 15 },
  };
}

export function removeOtherEntries(state: AppState): boolean {
  let changed = false;
  for (const ymKey of Object.keys(state.inc || {})) {
    const monthObj = state.inc[ymKey];
    if (!monthObj) continue;
    for (const key of Object.keys(monthObj)) {
      const [, vehName] = key.split('|');
      if (vehName === 'Other') {
        delete monthObj[key];
        changed = true;
      }
    }
  }
  if (state.veh.some((v) => v.n === 'Other')) {
    state.veh = state.veh.filter((v) => v.n !== 'Other');
    changed = true;
  }
  if (state.qf?.v?.includes('Other')) {
    state.qf = { ...state.qf, v: state.qf.v.filter((v) => v !== 'Other') };
    changed = true;
  }
  return changed;
}

export function applyHistoricalImports(state: AppState): boolean {
  if (!state.impd) {
    state.impd = {};
    if ((state.imp ?? 0) >= 1) {
      Object.keys(IMP).forEach((k) => {
        state.impd![k] = 1;
      });
    }
  }
  let changed = false;
  [IMP, IMP2].forEach((group) => {
    for (const k in group) {
      if (state.impd![k] && Object.keys(state.inc[k] || {}).length > 0) continue;
      const o = group[k];
      state.inc[k] = state.inc[k] || {};
      o.r.split(';').forEach((line) => {
        const [dayStr, valsStr] = line.split(':');
        if (!valsStr) return;
        valsStr.split(',').forEach((x, idx) => {
          const vehName = o.v[idx];
          if (x !== '' && vehName && vehName !== 'Other') {
            state.inc[k][`${dayStr}|${vehName}`] = +x;
          }
        });
      });
      state.impd![k] = 1;
      changed = true;
    }
  });
  if (removeOtherEntries(state)) {
    changed = true;
  }
  return changed;
}

export function loadInitialState(): AppState {
  let parsed: AppState | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) parsed = JSON.parse(raw) as AppState;
  } catch {
    parsed = null;
  }

  const base = createSeedState();
  const state: AppState = parsed
    ? {
        ...base,
        ...parsed,
        set: { ...base.set, ...(parsed.set || {}) },
        qf: parsed.qf || base.qf,
        dr: parsed.dr || base.dr,
        docs: parsed.docs && typeof parsed.docs === 'object' ? parsed.docs : {},
        mt: Array.isArray(parsed.mt) ? parsed.mt : base.mt,
        veh: Array.isArray(parsed.veh) && parsed.veh.length > 0 ? parsed.veh : base.veh,
        inc: parsed.inc || {},
      }
    : base;

  const imported = applyHistoricalImports(state);
  if (imported || !parsed) {
    saveState(state);
  }
  return state;
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ikey = (d: number | string, v: string) => `${d}|${v}`;

export const formatCurrency = (x: number | string | undefined) =>
  Number(x || 0).toLocaleString('en-IN');

export const maskDigits = (x: number | string | undefined): string => {
  const num = Math.abs(Math.round(Number(x || 0)));
  return '*'.repeat(Math.max(1, String(num).length));
};

export const maskCurrency = (x: number | string | undefined): string => {
  const raw = Number(x || 0);
  const sign = raw < 0 ? '-' : '';
  return `${sign}Rs ${maskDigits(raw)}`;
};

export const formatDateDisplay = (d: string) =>
  d ? d.split('-').reverse().join('/') : '';

export function getLocalDateStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function getLocalYm(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getYearOptions(selectedYear?: number): number[] {
  const maxYear = Math.max(2028, new Date().getFullYear() + 2, selectedYear || 0);
  const minYear = Math.min(2025, selectedYear || 2025);
  const years: number[] = [];
  for (let yr = minYear; yr <= maxYear; yr++) {
    years.push(yr);
  }
  return years;
}

export const getLatestPopulatedMonth = (inc: Record<string, Record<string, number>>): string => {
  const keys = Object.keys(inc)
    .filter((k) => Object.keys(inc[k] || {}).length > 0)
    .sort();
  return keys.length > 0 ? keys[keys.length - 1] : getLocalYm();
};

export function getTargetForMonth(
  ym: string,
  fallbackTarget: number,
  targetHistory?: Record<string, number>
): number {
  if (!targetHistory || typeof targetHistory !== 'object') {
    return fallbackTarget;
  }
  const validKeys = Object.keys(targetHistory)
    .filter((k) => /^\d{4}-\d{2}$/.test(k) && typeof targetHistory[k] === 'number' && targetHistory[k] >= 0)
    .sort((a, b) => a.localeCompare(b));
  if (validKeys.length === 0) {
    return fallbackTarget;
  }
  let matchedKey = validKeys[0];
  for (const key of validKeys) {
    if (key <= ym) {
      matchedKey = key;
    } else {
      break;
    }
  }
  return targetHistory[matchedKey];
}
