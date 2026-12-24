import {
  computeMovingAverage,
  computeUserStats,
  formatDateTR,
  getUserMeasurements
} from './metrics.js';

const chartInstances = {};

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

function themeVar(name, fallback) {
  const v = getComputedStyle(document.body).getPropertyValue(name).trim();
  return v || fallback;
}

function withAlpha(hex, alpha) {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getBaseOptions(ySuffix = '') {
  const grid = themeVar('--chart-grid', 'rgba(26,21,48,0.14)');
  const tick = themeVar('--chart-tick', 'rgba(26,21,48,0.75)');
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false
    },
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        backgroundColor: '#262322',
        titleColor: '#FFF8E1',
        bodyColor: '#FFD23F',
        padding: 10,
        cornerRadius: 10,
        titleFont: { family: 'Plus Jakarta Sans', size: 12, weight: '800' },
        bodyFont: { family: 'JetBrains Mono', size: 12, weight: '700' },
        callbacks: {
          label(ctx) {
            if (ctx.parsed.y === null || ctx.parsed.y === undefined) return null;
            return `${ctx.dataset.label}: ${ctx.parsed.y}${ySuffix}`;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: tick, font: { family: 'Plus Jakarta Sans', size: 11, weight: '700' }, maxRotation: 0 }
      },
      y: {
        grid: { color: grid },
        border: { display: false },
        ticks: {
          color: tick,
          font: { family: 'JetBrains Mono', size: 11, weight: '600' },
          callback: (val) => `${val}${ySuffix}`
        }
      }
    }
  };
}

export function renderCompetitionChart(canvasId, data, mode = 'progress') {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  destroyChart(canvasId);

  const mEntries = getUserMeasurements(data, 'mehmet');
  const yEntries = getUserMeasurements(data, 'yaren');
  const mStats = computeUserStats(data, 'mehmet');
  const yStats = computeUserStats(data, 'yaren');

  const dateSet = new Set([...mEntries.map((e) => e.date), ...yEntries.map((e) => e.date)]);
  const dates = [...dateSet].sort();
  const labels = dates.map(formatDateTR);

  const mapByDate = (entries) => {
    const map = {};
    entries.forEach((e) => {
      map[e.date] = e.weight;
    });
    return map;
  };

  const mMap = mapByDate(mEntries);
  const yMap = mapByDate(yEntries);

  const toProgress = (w, stats) => {
    if (w === undefined || w === null || stats.startWeight === null || stats.targetWeight === null) return null;
    const span = stats.startWeight - stats.targetWeight;
    if (span <= 0) return 0;
    return Number(Math.max(0, Math.min(100, ((stats.startWeight - w) / span) * 100)).toFixed(1));
  };

  const mSeries = dates.map((d) =>
    mode === 'progress' ? toProgress(mMap[d], mStats) : (mMap[d] ?? null)
  );
  const ySeries = dates.map((d) =>
    mode === 'progress' ? toProgress(yMap[d], yStats) : (yMap[d] ?? null)
  );

  const datasets = [
    {
      label: data.users.mehmet.name,
      data: mSeries,
      borderColor: '#1B8053',
      backgroundColor: 'rgba(27, 128, 83, 0.14)',
      borderWidth: 3.5,
      pointRadius: 5.5,
      pointHoverRadius: 7,
      pointBackgroundColor: '#1B8053',
      pointBorderColor: '#FFF8E1',
      pointBorderWidth: 2,
      tension: 0.32,
      spanGaps: true
    },
    {
      label: data.users.yaren.name,
      data: ySeries,
      borderColor: '#D63E44',
      backgroundColor: 'rgba(214, 62, 68, 0.14)',
      borderWidth: 3.5,
      pointRadius: 5.5,
      pointHoverRadius: 7,
      pointBackgroundColor: '#D63E44',
      pointBorderColor: '#FFF8E1',
      pointBorderWidth: 2,
      tension: 0.32,
      spanGaps: true
    }
  ];

  if (mode === 'weight' && dates.length > 0) {
    if (mStats.targetWeight) {
      datasets.push({
        label: `${data.users.mehmet.name} Hedef`,
        data: dates.map(() => mStats.targetWeight),
        borderColor: 'rgba(27, 128, 83, 0.45)',
        borderDash: [5, 5],
        borderWidth: 1.5,
        pointRadius: 0
      });
    }
    if (yStats.targetWeight) {
      datasets.push({
        label: `${data.users.yaren.name} Hedef`,
        data: dates.map(() => yStats.targetWeight),
        borderColor: 'rgba(214, 62, 68, 0.45)',
        borderDash: [5, 5],
        borderWidth: 1.5,
        pointRadius: 0
      });
    }
  }

  const opts = getBaseOptions(mode === 'progress' ? '%' : ' kg');
  if (mode === 'progress') {
    opts.scales.y.min = 0;
    opts.scales.y.max = 100;
  }

  chartInstances[canvasId] = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: opts
  });
}

export function renderUserWeightChart(canvasId, data, userId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  destroyChart(canvasId);

  const user = data.users[userId];
  const entries = getUserMeasurements(data, userId);
  const maData = computeMovingAverage(entries, 7);

  const labels = maData.map((d) => formatDateTR(d.date));
  const weights = maData.map((d) => d.weight);
  const movingAvg = maData.map((d) => d.movingAvg);

  const color = themeVar('--chart-line', '#FFFFFF');
  const fill = withAlpha(color, 0.16);
  const trendColor = themeVar('--chart-trend', '#FFC21A');
  const targetColor = themeVar('--chart-target', '#1A1530');
  const pointBorder = themeVar('--cream', '#FFF8E1');

  const datasets = [
    {
      label: 'Kilo',
      data: weights,
      borderColor: color,
      backgroundColor: fill,
      fill: true,
      borderWidth: 3.5,
      pointRadius: 5.5,
      pointBackgroundColor: color,
      pointBorderColor: pointBorder,
      pointBorderWidth: 2,
      tension: 0.3
    },
    {
      label: '7 Günlük Trend',
      data: movingAvg,
      borderColor: trendColor,
      borderWidth: 2.5,
      borderDash: [4, 4],
      pointRadius: 0,
      tension: 0.35
    }
  ];

  if (user.targetWeight && labels.length > 0) {
    datasets.push({
      label: 'Hedef',
      data: labels.map(() => user.targetWeight),
      borderColor: targetColor,
      borderWidth: 2,
      borderDash: [6, 5],
      pointRadius: 0
    });
  }

  chartInstances[canvasId] = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: getBaseOptions(' kg')
  });
}

export const HEALTH_CHART_META = {
  bodyScore: { label: 'Vücut Puanı', suffix: '' },
  bodyFat: { label: 'Vücut Yağı', suffix: '%' },
  muscleMass: { label: 'Kas Kütlesi', suffix: ' kg' },
  water: { label: 'Vücut Suyu', suffix: '%' },
  visceralFat: { label: 'Viseral Yağ', suffix: '' },
  bmr: { label: 'Bazal Met.', suffix: ' kcal' },
  bmi: { label: 'VKE', suffix: '' },
  fatMassKg: { label: 'Yağ Kütlesi', suffix: ' kg' },
  leanMassKg: { label: 'Yağsız Kütle', suffix: ' kg' }
};

export function renderUserHealthChart(canvasId, data, userId, metricKey = 'bodyScore') {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  destroyChart(canvasId);

  const user = data.users[userId];
  const entries = getUserMeasurements(data, userId);
  const meta = HEALTH_CHART_META[metricKey] || HEALTH_CHART_META.bodyScore;

  const points = entries
    .map((e) => {
      let val = null;
      if (metricKey === 'fatMassKg') {
        if (e.weight && e.bodyFat) val = Number(((e.weight * e.bodyFat) / 100).toFixed(2));
      } else if (metricKey === 'leanMassKg') {
        if (e.weight && e.bodyFat) {
          const fm = (e.weight * e.bodyFat) / 100;
          val = Number((e.weight - fm).toFixed(2));
        }
      } else if (metricKey === 'bmi') {
        val = e.bmi ?? (e.weight && user.heightCm ? Number((e.weight / ((user.heightCm / 100) ** 2)).toFixed(1)) : null);
      } else {
        val = e[metricKey] ?? null;
      }
      return { date: e.date, val };
    })
    .filter((p) => p.val !== null && p.val !== undefined && !Number.isNaN(p.val));

  const color = themeVar('--chart-line', '#FFFFFF');
  const fill = withAlpha(color, 0.16);
  const pointBorder = themeVar('--cream', '#FFF8E1');

  chartInstances[canvasId] = new Chart(canvas, {
    type: 'line',
    data: {
      labels: points.map((p) => formatDateTR(p.date)),
      datasets: [
        {
          label: meta.label,
          data: points.map((p) => p.val),
          borderColor: color,
          backgroundColor: fill,
          fill: true,
          borderWidth: 3.5,
          pointRadius: 5.5,
          pointBackgroundColor: color,
          pointBorderColor: pointBorder,
          pointBorderWidth: 2,
          tension: 0.32
        }
      ]
    },
    options: getBaseOptions(meta.suffix)
  });

  return points.length;
}
