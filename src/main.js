import {
  Chart,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  CategoryScale,
} from "chart.js";
import prices from "./data/prices.json";
import {
  PERIODS,
  alignSeries,
  formatDate,
  formatPct,
  formatPx,
  sliceWindow,
  summarizeWindow,
} from "./returns.js";

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
);

const aligned = alignSeries(prices.series);
const state = { period: "3Y" };

const returnCanvas = document.getElementById("return-chart");
const spreadCanvas = document.getElementById("spread-chart");
const periodsEl = document.getElementById("periods");
const kpisEl = document.getElementById("kpis");

document.getElementById("as-of-label").textContent = prices.asOf;

const labels = {
  "1M": "1M",
  "3M": "3M",
  "6M": "6M",
  YTD: "YTD",
  "1Y": "1Y",
  "3Y": "3Y",
  SNAP: "截图3Y",
  MAX: "MAX",
};

for (const period of PERIODS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = labels[period];
  btn.dataset.period = period;
  btn.setAttribute("role", "tab");
  btn.addEventListener("click", () => {
    state.period = period;
    render();
  });
  periodsEl.append(btn);
}

const tooltipTitle = (items) => {
  const idx = items[0]?.dataIndex;
  const dates = returnChart.$dates;
  return dates?.[idx] ? formatLongDate(dates[idx]) : "";
};

function formatLongDate(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function htmlTooltip(context, kind) {
  const { chart, tooltip } = context;
  let el = chart.canvas.parentNode.querySelector(".chart-tip");
  if (!el) {
    el = document.createElement("div");
    el.className = "chart-tip";
    chart.canvas.parentNode.append(el);
  }
  if (tooltip.opacity === 0) {
    el.style.opacity = "0";
    return;
  }
  const idx = tooltip.dataPoints?.[0]?.dataIndex;
  if (idx == null) return;
  const dates = chart.$dates;
  const stats = chart.$stats;
  if (kind === "return") {
    el.innerHTML = `
      <div class="tip-date">${formatLongDate(dates[idx])}</div>
      <div class="tip-row cgdv"><b>CGDV</b> Price ${formatPx(stats.window.cgdvPx[idx])} · Total Return ${formatPct(stats.cPath[idx])}</div>
      <div class="tip-row qqq"><b>QQQ</b> Price ${formatPx(stats.window.qqqPx[idx])} · Total Return ${formatPct(stats.qPath[idx])}</div>
    `;
  } else {
    el.innerHTML = `
      <div class="tip-date">${formatLongDate(dates[idx])}</div>
      <div class="tip-row">Spread ${formatPct(stats.spread[idx], 2)}</div>
      <div class="tip-row qqq">QQQ ${formatPct(stats.qPath[idx])}</div>
      <div class="tip-row cgdv">CGDV ${formatPct(stats.cPath[idx])}</div>
    `;
  }
  el.style.opacity = "1";
  const { offsetLeft, offsetTop } = chart.canvas;
  el.style.left = `${offsetLeft + tooltip.caretX + 12}px`;
  el.style.top = `${offsetTop + tooltip.caretY - 12}px`;
}

const axisOpts = {
  ticks: {
    color: "#6b6458",
    font: { family: "Segoe UI, Helvetica Neue, sans-serif", size: 11 },
    callback: (value) => `${value.toFixed(2)}%`,
  },
  grid: { color: "rgba(28, 25, 21, 0.08)" },
  border: { display: false },
};

const returnChart = new Chart(returnCanvas, {
  type: "line",
  data: { labels: [], datasets: [] },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: false,
        external: (ctx) => htmlTooltip(ctx, "return"),
      },
    },
    elements: { point: { radius: 0, hoverRadius: 4 } },
    scales: {
      x: {
        ticks: {
          color: "#6b6458",
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 8,
          font: { family: "Segoe UI, Helvetica Neue, sans-serif", size: 11 },
          callback: (value) => {
            const iso = returnChart.data.labels[value];
            return iso ? iso.slice(0, 4) : "";
          },
        },
        grid: { display: false },
        border: { display: false },
      },
      y: axisOpts,
    },
  },
});

const spreadChart = new Chart(spreadCanvas, {
  type: "line",
  data: { labels: [], datasets: [] },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: false,
        external: (ctx) => htmlTooltip(ctx, "spread"),
      },
    },
    elements: { point: { radius: 0, hoverRadius: 3 } },
    scales: {
      x: {
        ticks: {
          color: "#6b6458",
          maxRotation: 0,
          maxTicksLimit: 8,
          font: { family: "Segoe UI, Helvetica Neue, sans-serif", size: 11 },
          callback: (value) => {
            const iso = spreadChart.data.labels[value];
            return iso ? iso.slice(0, 4) : "";
          },
        },
        grid: { display: false },
        border: { display: false },
      },
      y: axisOpts,
    },
  },
});

function lineDataset(label, data, color, fill) {
  return {
    label,
    data,
    borderColor: color,
    backgroundColor: fill ?? "transparent",
    borderWidth: 2,
    tension: 0.12,
    fill: Boolean(fill),
    spanGaps: true,
  };
}

function kpi(label, value, sub, lead) {
  return `<article class="kpi ${lead ?? ""}"><p class="label">${label}</p><p class="value">${value}</p><p class="sub">${sub}</p></article>`;
}

function render() {
  for (const btn of periodsEl.querySelectorAll("button")) {
    btn.setAttribute("aria-selected", String(btn.dataset.period === state.period));
  }

  const window = sliceWindow(aligned, state.period, prices.asOf, prices.snapshot);
  const stats = summarizeWindow(window);
  stats.window = window;

  document.getElementById("range-label").textContent =
    `${formatDate(stats.startDate)} – ${formatDate(stats.endDate)}`;

  const qLead = stats.spreadEnd >= 0;
  document.getElementById("verdict-body").textContent = qLead
    ? `当前窗口里 QQQ 以 ${formatPct(stats.qEnd)} 领先 CGDV ${formatPct(stats.cEnd)}，累计收益差 ${formatPct(stats.spreadEnd)}。截图时点则是 CGDV 略胜，低波动在急跌日把终点抢过去了。`
    : `当前窗口里 CGDV 以 ${formatPct(stats.cEnd)} 领先 QQQ ${formatPct(stats.qEnd)}，累计收益差 ${formatPct(stats.spreadEnd)}。价值线更平滑，成长线弹性更大。`;

  kpisEl.innerHTML = [
    kpi("QQQ 累计收益", formatPct(stats.qEnd), `Price ${formatPx(stats.qPrice)}`, "lead-qqq"),
    kpi("CGDV 累计收益", formatPct(stats.cEnd), `Price ${formatPx(stats.cPrice)}`, "lead-cgdv"),
    kpi(
      "趋势差 QQQ−CGDV",
      formatPct(stats.spreadEnd),
      qLead ? "成长领先" : "价值领先",
      qLead ? "lead-qqq" : "lead-cgdv",
    ),
    kpi(
      "年化波动",
      `${stats.qVol.toFixed(1)} / ${stats.cVol.toFixed(1)}`,
      "QQQ / CGDV，252 日",
    ),
  ].join("");

  const shot = prices.snapshot;
  const now3y = summarizeWindow(sliceWindow(aligned, "3Y", prices.asOf, shot));
  const sameStart = summarizeWindow(sliceWindow(aligned, "SNAP", prices.asOf, {
    ...shot,
    lastTrade: prices.asOf,
  }));

  document.getElementById("now-note").innerHTML =
    `同一 2023-08-01 起点滚到 ${prices.asOf}：QQQ ${formatPct(sameStart.qEnd)}（${formatPx(sameStart.qPrice)}），CGDV ${formatPct(sameStart.cEnd)}（${formatPx(sameStart.cPrice)}）。滚动 3Y 窗口则是 QQQ ${formatPct(now3y.qEnd)} vs CGDV ${formatPct(now3y.cEnd)}，差 ${formatPct(now3y.spreadEnd)}。截图后 QQQ 从 687.99 反弹到 ${formatPx(sameStart.qPrice)}，把领先权夺了回来。`;

  document.getElementById("why-note").innerHTML =
    `窗口内日收益相关 ${now3y.corr.toFixed(2)}，但 CGDV 对 QQQ 的 beta 只有 ${now3y.beta.toFixed(2)}；年化波动 ${now3y.qVol.toFixed(1)}% vs ${now3y.cVol.toFixed(1)}%，最大回撤 ${formatPct(now3y.qMdd)} vs ${formatPct(now3y.cMdd)}。QQQ 曾在 ${now3y.maxSpread.date} 把差距拉开到 ${formatPct(now3y.maxSpread.value)}，随后 7 月急跌把差收到截图时的负值附近。`;

  returnChart.$dates = window.dates;
  returnChart.$stats = stats;
  spreadChart.$dates = window.dates;
  spreadChart.$stats = stats;

  returnChart.data.labels = window.dates;
  returnChart.data.datasets = [
    lineDataset("QQQ", stats.qPath, "#3b82f6"),
    lineDataset("CGDV", stats.cPath, "#ea7a2f"),
  ];
  returnChart.update("none");

  const spreadFill = stats.spread.map((v) => (v == null ? null : Math.max(v, 0)));
  const spreadNeg = stats.spread.map((v) => (v == null ? null : Math.min(v, 0)));
  spreadChart.data.labels = window.dates;
  spreadChart.data.datasets = [
    {
      ...lineDataset("领先", spreadFill, "rgba(59,130,246,0.9)", "rgba(59,130,246,0.18)"),
      borderWidth: 0,
    },
    {
      ...lineDataset("落后", spreadNeg, "rgba(234,122,47,0.9)", "rgba(234,122,47,0.18)"),
      borderWidth: 0,
    },
    lineDataset("Spread", stats.spread, "#1c1915"),
  ];
  spreadChart.update("none");
}

const tipCss = document.createElement("style");
tipCss.textContent = `
  .chart-wrap { position: relative; }
  .chart-tip {
    position: absolute;
    z-index: 5;
    min-width: 240px;
    padding: 10px 12px;
    background: #1c1915;
    color: #f6f1e8;
    font-family: "Segoe UI", "Helvetica Neue", sans-serif;
    font-size: 12px;
    line-height: 1.45;
    pointer-events: none;
    opacity: 0;
    transition: opacity 80ms linear;
    box-shadow: 0 12px 30px rgba(0,0,0,.18);
  }
  .chart-tip .tip-date { color: #cbbfae; margin-bottom: 6px; }
  .chart-tip .tip-row.qqq b { color: #93c5fd; }
  .chart-tip .tip-row.cgdv b { color: #fdba74; }
`;
document.head.append(tipCss);

render();
