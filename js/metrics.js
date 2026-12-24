import { getTodayISO } from './store.js';

export function sortMeasurementsAsc(list) {
  return [...list].sort((a, b) => {
    const da = `${a.date}T${a.time || '00:00'}`;
    const db = `${b.date}T${b.time || '00:00'}`;
    return da.localeCompare(db);
  });
}

export function getUserMeasurements(data, userId) {
  return sortMeasurementsAsc(data.measurements.filter((m) => m.userId === userId));
}

export function getLatestMeasurement(data, userId, onlyFull = false) {
  const list = getUserMeasurements(data, userId).filter((m) => (onlyFull ? m.mode === 'full' : true));
  return list.length ? list[list.length - 1] : null;
}

export function getLatestMetricValue(data, userId, field) {
  const list = getUserMeasurements(data, userId);
  for (let i = list.length - 1; i >= 0; i--) {
    const val = list[i][field];
    if (val !== null && val !== undefined && val !== '') {
      return { value: val, entry: list[i] };
    }
  }
  return null;
}

export function computeBMI(weightKg, heightCm) {
  if (!weightKg || !heightCm) return null;
  const h = heightCm / 100;
  return Number((weightKg / (h * h)).toFixed(1));
}

export function parseISODate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function diffDays(dateStrA, dateStrB) {
  const msPerDay = 24 * 60 * 60 * 1000;
  const a = parseISODate(dateStrA).getTime();
  const b = parseISODate(dateStrB).getTime();
  return Math.round((b - a) / msPerDay);
}

export function addDaysISO(dateStr, days) {
  const dt = parseISODate(dateStr);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateTR(dateStr) {
  if (!dateStr) return '-';
  const dt = parseISODate(dateStr);
  return dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function formatFullDateTR(dateStr) {
  if (!dateStr) return '-';
  const dt = parseISODate(dateStr);
  return dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function computeChallengeTimeline(challenge) {
  const today = getTodayISO();
  const totalDays = Math.max(1, diffDays(challenge.startDate, challenge.endDate));
  const elapsedRaw = diffDays(challenge.startDate, today);
  const elapsedDays = Math.max(0, Math.min(totalDays, elapsedRaw));
  const remainingDays = Math.max(0, diffDays(today, challenge.endDate));
  const pct = Math.round((elapsedDays / totalDays) * 100);
  return { totalDays, elapsedDays, remainingDays, pct, today };
}

export function computeMovingAverage(measurements, windowDays = 7) {
  const sorted = sortMeasurementsAsc(measurements);
  return sorted.map((item) => {
    const itemMs = parseISODate(item.date).getTime();
    const minMs = itemMs - (windowDays - 1) * 24 * 60 * 60 * 1000;
    const inWindow = sorted.filter((m) => {
      const t = parseISODate(m.date).getTime();
      return t >= minMs && t <= itemMs && typeof m.weight === 'number';
    });
    const avg = inWindow.reduce((sum, m) => sum + m.weight, 0) / (inWindow.length || 1);
    return {
      date: item.date,
      weight: item.weight,
      movingAvg: Number(avg.toFixed(2))
    };
  });
}

export function computeUserStats(data, userId) {
  const user = data.users[userId];
  const entries = getUserMeasurements(data, userId);
  const latest = entries.length ? entries[entries.length - 1] : null;
  const previous = entries.length >= 2 ? entries[entries.length - 2] : null;
  const timeline = computeChallengeTimeline(data.challenge);

  const startWeight = user.startWeight ?? (entries.length ? entries[0].weight : null);
  const targetWeight = user.targetWeight;
  const currentWeight = latest ? latest.weight : null;

  let progressPct = 0;
  let rawProgressPct = 0;
  let lostFromStart = null;
  let remainingToTarget = null;
  let lastDelta = null;

  if (currentWeight !== null && startWeight !== null && targetWeight !== null) {
    const totalToLose = startWeight - targetWeight;
    lostFromStart = Number((startWeight - currentWeight).toFixed(2));
    remainingToTarget = Number((currentWeight - targetWeight).toFixed(2));
    if (totalToLose > 0) {
      rawProgressPct = ((startWeight - currentWeight) / totalToLose) * 100;
      progressPct = Math.max(0, Math.min(100, Number(rawProgressPct.toFixed(1))));
    }
  }

  if (latest && previous) {
    lastDelta = Number((latest.weight - previous.weight).toFixed(2));
  }

  // Required weekly pace & ETA
  let requiredWeeklyPace = null;
  let currentWeeklyPace = null;
  let estimatedGoalDate = null;

  if (remainingToTarget !== null && remainingToTarget > 0 && timeline.remainingDays > 0) {
    requiredWeeklyPace = Number((remainingToTarget / (timeline.remainingDays / 7)).toFixed(2));
  }

  if (entries.length >= 2) {
    const first = entries[0];
    const spanDays = Math.max(1, diffDays(first.date, latest.date));
    if (spanDays >= 2) {
      const lostSpan = first.weight - latest.weight;
      currentWeeklyPace = Number(((lostSpan / spanDays) * 7).toFixed(2));
      if (currentWeeklyPace > 0.05 && remainingToTarget > 0) {
        const daysNeeded = Math.round((remainingToTarget / currentWeeklyPace) * 7);
        if (daysNeeded <= 730) {
          estimatedGoalDate = addDaysISO(latest.date, daysNeeded);
        }
      }
    }
  }

  // Derived body composition metrics (from latest available measurement for each field)
  const latestFatPct = getLatestMetricValue(data, userId, 'bodyFat')?.value ?? null;
  const latestMuscleKg = getLatestMetricValue(data, userId, 'muscleMass')?.value ?? null;
  const latestWaterPct = getLatestMetricValue(data, userId, 'water')?.value ?? null;
  const latestBmr = getLatestMetricValue(data, userId, 'bmr')?.value ?? null;
  const latestVisceral = getLatestMetricValue(data, userId, 'visceralFat')?.value ?? null;
  const latestProteinPct = getLatestMetricValue(data, userId, 'protein')?.value ?? null;
  const latestBoneKg = getLatestMetricValue(data, userId, 'boneMass')?.value ?? null;
  const latestScore = getLatestMetricValue(data, userId, 'bodyScore')?.value ?? null;
  const latestBodyType = getLatestMetricValue(data, userId, 'bodyType')?.value ?? null;

  const weightForDerived = currentWeight;
  const bmi = latest?.bmi ?? computeBMI(weightForDerived, user.heightCm);
  const fatMassKg =
    weightForDerived !== null && latestFatPct !== null
      ? Number(((weightForDerived * latestFatPct) / 100).toFixed(2))
      : null;
  const leanMassKg =
    weightForDerived !== null && fatMassKg !== null
      ? Number((weightForDerived - fatMassKg).toFixed(2))
      : null;
  const muscleToFatRatio =
    latestMuscleKg !== null && fatMassKg && fatMassKg > 0
      ? Number((latestMuscleKg / fatMassKg).toFixed(2))
      : null;

  // Ideal weight range (BMI 18.5 - 24.9, midpoint 22)
  const hM = user.heightCm ? user.heightCm / 100 : null;
  const idealWeightMid = hM ? Number((22 * hM * hM).toFixed(1)) : null;

  return {
    user,
    entries,
    latest,
    startWeight,
    currentWeight,
    targetWeight,
    progressPct,
    rawProgressPct,
    lostFromStart,
    remainingToTarget,
    lastDelta,
    requiredWeeklyPace,
    currentWeeklyPace,
    estimatedGoalDate,
    bmi,
    fatMassKg,
    leanMassKg,
    muscleToFatRatio,
    idealWeightMid,
    latestMetrics: {
      bodyScore: latestScore,
      bodyType: latestBodyType,
      bmi,
      bodyFat: latestFatPct,
      water: latestWaterPct,
      bmr: latestBmr,
      visceralFat: latestVisceral,
      protein: latestProteinPct,
      muscleMass: latestMuscleKg,
      boneMass: latestBoneKg
    }
  };
}

export function getMetricBadge(metricKey, value, gender = 'male') {
  if (value === null || value === undefined || value === '') {
    return { label: 'Veri yok', cls: 'status-normal' };
  }
  switch (metricKey) {
    case 'bmi':
      if (value < 18.5) return { label: 'Zayıf', cls: 'status-warn' };
      if (value < 25) return { label: 'Normal', cls: 'status-good' };
      if (value < 30) return { label: 'Fazla Kilolu', cls: 'status-warn' };
      return { label: 'Çok yüksek', cls: 'status-high' };
    case 'bodyFat': {
      const high = gender === 'male' ? 25 : 35;
      const mid = gender === 'male' ? 20 : 30;
      const low = gender === 'male' ? 10 : 18;
      if (value < low) return { label: 'Düşük', cls: 'status-warn' };
      if (value <= mid) return { label: 'İdeal', cls: 'status-good' };
      if (value <= high) return { label: 'Yüksek', cls: 'status-warn' };
      return { label: 'Çok yüksek', cls: 'status-high' };
    }
    case 'water': {
      const min = gender === 'male' ? 55 : 45;
      if (value < min) return { label: 'Yetersiz', cls: 'status-warn' };
      return { label: 'İyi', cls: 'status-good' };
    }
    case 'visceralFat':
      if (value <= 9) return { label: 'Normal', cls: 'status-good' };
      if (value <= 14) return { label: 'Yüksek', cls: 'status-warn' };
      return { label: 'Çok yüksek', cls: 'status-high' };
    case 'protein':
      if (value < 16) return { label: 'Düşük', cls: 'status-warn' };
      if (value <= 20) return { label: 'Normal', cls: 'status-good' };
      return { label: 'Yüksek', cls: 'status-good' };
    case 'boneMass':
      if (value < 2.2) return { label: 'Düşük', cls: 'status-warn' };
      return { label: 'Normal', cls: 'status-good' };
    case 'muscleMass':
      return { label: 'İyi', cls: 'status-good' };
    case 'bmr':
      return { label: value >= 1600 ? 'Aktif' : 'Standart', cls: 'status-normal' };
    default:
      return { label: 'Normal', cls: 'status-normal' };
  }
}

export function computeStreak(userCheckins = {}, field = 'diet') {
  const today = getTodayISO();
  const yesterday = addDaysISO(today, -1);

  let cursor = userCheckins[today]?.[field] ? today : (userCheckins[yesterday]?.[field] ? yesterday : null);
  if (!cursor) return 0;

  let streak = 0;
  while (userCheckins[cursor]?.[field]) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return streak;
}

export function countTotalCheckins(userCheckins = {}) {
  let dietCount = 0;
  let sportCount = 0;
  Object.values(userCheckins).forEach((day) => {
    if (day?.diet) dietCount += 1;
    if (day?.sport) sportCount += 1;
  });
  return { dietCount, sportCount };
}
