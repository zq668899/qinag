/** @typedef {"1M" | "3M" | "6M" | "YTD" | "1Y" | "3Y" | "MAX" | "SNAP"} Period */

export const PERIODS = ["1M", "3M", "6M", "YTD", "1Y", "3Y", "SNAP", "MAX"];

const PERIOD_MONTHS = {
  "1M": 1,
  "3M": 3,
  "6M": 6,
  "1Y": 12,
  "3Y": 36,
};

/**
 * @param {string} iso
 * @param {number} months
 */
export function shiftMonths(iso, months) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString().slice(0, 10);
}

/**
 * Last observation on or before `target`, else the first observation.
 * @param {string[]} dates
 * @param {string} target
 */
export function onOrBefore(dates, target) {
  let lo = 0;
  let hi = dates.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] <= target) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found >= 0 ? dates[found] : dates[0];
}

/**
 * @param {{ d: string, qqq?: { c: number, adj: number }, cgdv?: { c: number, adj: number } }[]} series
 */
export function alignSeries(series) {
  const dates = [];
  const qqqAdj = [];
  const cgdvAdj = [];
  const qqqPx = [];
  const cgdvPx = [];
  let lastQ = null;
  let lastC = null;

  for (const row of series) {
    if (row.qqq) lastQ = row.qqq;
    if (row.cgdv) lastC = row.cgdv;
    if (!lastQ || !lastC) continue;
    dates.push(row.d);
    qqqAdj.push(lastQ.adj);
    cgdvAdj.push(lastC.adj);
    qqqPx.push(row.qqq ? row.qqq.c : null);
    cgdvPx.push(row.cgdv ? row.cgdv.c : null);
  }

  return { dates, qqqAdj, cgdvAdj, qqqPx, cgdvPx };
}

/**
 * @param {{ dates: string[] }} aligned
 * @param {Period} period
 * @param {string} asOf
 * @param {{ range?: string[] }} [snapshot]
 */
export function windowStart(aligned, period, asOf, snapshot) {
  const end = onOrBefore(aligned.dates, asOf);
  if (period === "MAX") return aligned.dates[0];
  if (period === "SNAP") return snapshot?.range?.[0] ?? "2023-08-01";
  if (period === "YTD") return `${asOf.slice(0, 4)}-01-01`;
  return shiftMonths(end, PERIOD_MONTHS[period]);
}

/**
 * @param {ReturnType<typeof alignSeries>} aligned
 * @param {Period} period
 * @param {string} asOf
 * @param {{ range?: string[], lastTrade?: string }} [snapshot]
 */
export function sliceWindow(aligned, period, asOf, snapshot) {
  const endTarget =
    period === "SNAP" ? snapshot?.lastTrade ?? snapshot?.range?.[1] ?? asOf : asOf;
  const startTarget = windowStart(aligned, period, endTarget, snapshot);
  const startDate = onOrBefore(aligned.dates, startTarget);
  const endDate = onOrBefore(aligned.dates, endTarget);
  const start = aligned.dates.indexOf(startDate);
  const end = aligned.dates.indexOf(endDate);
  if (start < 0 || end < 0 || end < start) {
    throw new Error(`invalid window ${startDate} → ${endDate}`);
  }
  const pick = (arr) => arr.slice(start, end + 1);
  return {
    startDate,
    endDate,
    dates: pick(aligned.dates),
    qqqAdj: pick(aligned.qqqAdj),
    cgdvAdj: pick(aligned.cgdvAdj),
    qqqPx: pick(aligned.qqqPx),
    cgdvPx: pick(aligned.cgdvPx),
  };
}

/**
 * @param {number[]} values
 */
export function totalReturnPath(values) {
  const base = values.find((v) => v != null && Number.isFinite(v));
  if (!base) return values.map(() => null);
  return values.map((v) => (v == null ? null : (v / base - 1) * 100));
}

/**
 * @param {number[]} values
 */
export function lastNumber(values) {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (values[i] != null && Number.isFinite(values[i])) return values[i];
  }
  return null;
}

/**
 * @param {number[]} daily
 */
export function annualizedVol(daily) {
  if (daily.length < 2) return null;
  const mean = daily.reduce((s, x) => s + x, 0) / daily.length;
  const varSum = daily.reduce((s, x) => s + (x - mean) ** 2, 0) / (daily.length - 1);
  return Math.sqrt(varSum) * Math.sqrt(252) * 100;
}

/**
 * @param {number[]} values
 */
export function maxDrawdown(values) {
  let peak = -Infinity;
  let dd = 0;
  for (const v of values) {
    if (v == null) continue;
    if (v > peak) peak = v;
    const cur = v / peak - 1;
    if (cur < dd) dd = cur;
  }
  return dd * 100;
}

/**
 * @param {number[]} a
 * @param {number[]} b
 */
export function dailyReturns(values) {
  const out = [];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] == null || values[i - 1] == null) continue;
    out.push(values[i] / values[i - 1] - 1);
  }
  return out;
}

export function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  if (va === 0 || vb === 0) return null;
  return cov / Math.sqrt(va * vb);
}

export function beta(dependent, independent) {
  const n = Math.min(dependent.length, independent.length);
  if (n < 3) return null;
  const mx = independent.reduce((s, x) => s + x, 0) / n;
  const my = dependent.reduce((s, x) => s + x, 0) / n;
  let cov = 0;
  let vx = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = independent[i] - mx;
    cov += dx * (dependent[i] - my);
    vx += dx * dx;
  }
  if (vx === 0) return null;
  return cov / vx;
}

/**
 * @param {ReturnType<typeof sliceWindow>} window
 */
export function summarizeWindow(window) {
  const qPath = totalReturnPath(window.qqqAdj);
  const cPath = totalReturnPath(window.cgdvAdj);
  const qEnd = lastNumber(qPath);
  const cEnd = lastNumber(cPath);
  const spread = qPath.map((q, i) =>
    q == null || cPath[i] == null ? null : q - cPath[i],
  );
  const qDaily = dailyReturns(window.qqqAdj);
  const cDaily = dailyReturns(window.cgdvAdj);
  let maxSpread = { value: -Infinity, date: null, q: null, c: null };
  let minSpread = { value: Infinity, date: null, q: null, c: null };
  for (let i = 0; i < spread.length; i += 1) {
    const s = spread[i];
    if (s == null) continue;
    if (s > maxSpread.value) {
      maxSpread = { value: s, date: window.dates[i], q: qPath[i], c: cPath[i] };
    }
    if (s < minSpread.value) {
      minSpread = { value: s, date: window.dates[i], q: qPath[i], c: cPath[i] };
    }
  }
  return {
    startDate: window.startDate,
    endDate: window.endDate,
    qPath,
    cPath,
    spread,
    qEnd,
    cEnd,
    spreadEnd: qEnd == null || cEnd == null ? null : qEnd - cEnd,
    qPrice: lastNumber(window.qqqPx),
    cPrice: lastNumber(window.cgdvPx),
    qVol: annualizedVol(qDaily),
    cVol: annualizedVol(cDaily),
    qMdd: maxDrawdown(window.qqqAdj),
    cMdd: maxDrawdown(window.cgdvAdj),
    corr: correlation(qDaily, cDaily),
    beta: beta(cDaily, qDaily),
    maxSpread,
    minSpread,
  };
}

export function formatPct(value, digits = 2) {
  if (value == null || Number.isNaN(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatPx(value, digits = 2) {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function formatDate(iso) {
  const [y, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}/${y}`;
}
