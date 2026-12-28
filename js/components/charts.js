const chartRegistry = new Map();

function getThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    textPrimary: styles.getPropertyValue('--text-primary').trim() || '#0f172a',
    textSecondary: styles.getPropertyValue('--text-secondary').trim() || '#475569',
    border: styles.getPropertyValue('--border-color').trim() || '#d8e0eb',
    brand: styles.getPropertyValue('--brand-primary').trim() || '#1d4ed8',
    surface: styles.getPropertyValue('--bg-surface').trim() || '#ffffff'
  };
}

export function destroyChart(canvasId) {
  const existing = chartRegistry.get(canvasId);
  if (existing) {
    existing.destroy();
    chartRegistry.delete(canvasId);
  }
}

export function destroyAllCharts() {
  for (const chart of chartRegistry.values()) {
    chart.destroy();
  }
  chartRegistry.clear();
}

export const PALETTE = [
  '#2563eb',
  '#0ea5e9',
  '#14b8a6',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#64748b',
  '#10b981',
  '#f97316',
  '#6366f1'
];

export function renderDoughnutChart(canvas, { labels, values, colors }) {
  if (!canvas || typeof window.Chart === 'undefined') return null;
  const id = canvas.id || Math.random().toString(36).slice(2);
  destroyChart(id);

  const theme = getThemeColors();
  const chart = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors || labels.map((_, i) => PALETTE[i % PALETTE.length]),
          borderColor: theme.surface,
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: theme.textSecondary,
            usePointStyle: true,
            padding: 14,
            font: { size: 13 }
          }
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const val = Number(ctx.raw) || 0;
              const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
              return ` ${ctx.label}: NT$ ${Math.round(val).toLocaleString('zh-TW')} (${pct}%)`;
            }
          }
        }
      }
    }
  });

  chartRegistry.set(id, chart);
  return chart;
}

/**
 * 計算淨值走勢圖 Y 軸合理上下界：
 * 當資料筆數少、數值全部相同或波動極小時，自動展開緩衝區間，
 * 避免 Chart.js 產生過密的相近刻度而重複顯示相同標籤。
 */
export function computeLineYAxisBounds(values = []) {
  const nums = values.map((v) => Number(v)).filter((v) => Number.isFinite(v));
  if (!nums.length) return { suggestedMin: 0, suggestedMax: 10000 };

  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  const span = maxVal - minVal;
  const maxAbs = Math.max(Math.abs(minVal), Math.abs(maxVal));

  if (maxVal === 0 && minVal === 0) {
    return { suggestedMin: 0, suggestedMax: 10000 };
  }

  // 當只有 1 筆資料、數值相同或變動幅度小於 5% 時，主動拉開刻度區間
  const minDesiredSpan = Math.max(maxAbs * 0.1, 2000);
  if (span < minDesiredSpan) {
    const center = (minVal + maxVal) / 2;
    const halfSpan = Math.max(minDesiredSpan / 2, Math.abs(center) * 0.15, 1000);
    // 向上取整至 1000 的倍數，讓 Chart.js 產生乾淨的刻度間距
    const niceHalf = Math.ceil(halfSpan / 1000) * 1000;
    let suggestedMin = Math.floor((center - niceHalf) / 1000) * 1000;
    let suggestedMax = Math.ceil((center + niceHalf) / 1000) * 1000;
    if (minVal >= 0 && suggestedMin < 0) suggestedMin = 0;
    if (suggestedMax <= suggestedMin) suggestedMax = suggestedMin + 2000;
    return { suggestedMin, suggestedMax };
  }

  return {};
}

/**
 * 依實際刻度間距動態格式化 Y 軸數值：
 * - 間距 >= 1,000 且數值達萬以上才縮寫為「萬」（避免 11,800 與 12,100 同時四捨五入為 1.2萬）
 * - 間距 < 1,000 時顯示完整千分位整數
 */
export function formatYAxisTick(val, step = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  if (n === 0) return '0';

  const absStep = Math.abs(Number(step) || 0);
  if (Math.abs(n) >= 10000 && absStep >= 1000) {
    const wan = n / 10000;
    const formatted = Number(wan.toFixed(1)).toLocaleString('zh-TW', { maximumFractionDigits: 1 });
    return `${formatted}萬`;
  }

  return Math.round(n).toLocaleString('zh-TW');
}

export function renderLineChart(canvas, { labels, values, label = '淨資產（TWD）' }) {
  if (!canvas || typeof window.Chart === 'undefined') return null;
  const id = canvas.id || Math.random().toString(36).slice(2);
  destroyChart(id);

  const theme = getThemeColors();
  const yBounds = computeLineYAxisBounds(values);

  const chart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label,
          data: values,
          borderColor: theme.brand,
          backgroundColor: 'rgba(37, 99, 235, 0.12)',
          fill: true,
          tension: 0.25,
          pointRadius: labels.length <= 15 ? 3 : 0,
          pointHoverRadius: 5,
          borderWidth: 2.5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label(ctx) {
              return ` NT$ ${Math.round(Number(ctx.raw) || 0).toLocaleString('zh-TW')}`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: theme.textSecondary, maxTicksLimit: 6 },
          grid: { display: false }
        },
        y: {
          ...yBounds,
          ticks: {
            color: theme.textSecondary,
            maxTicksLimit: 5,
            precision: 0,
            callback(val, index, ticks) {
              const step =
                Array.isArray(ticks) && ticks.length >= 2
                  ? Math.abs(Number(ticks[1].value) - Number(ticks[0].value))
                  : 0;
              const formatted = formatYAxisTick(val, step);
              if (index > 0 && Array.isArray(ticks)) {
                const prevFormatted = formatYAxisTick(ticks[index - 1].value, step);
                if (formatted === prevFormatted) return '';
              }
              return formatted;
            }
          },
          grid: { color: theme.border }
        }
      }
    }
  });

  chartRegistry.set(id, chart);
  return chart;
}

export function renderHorizontalBarChart(canvas, { labels, values, colors }) {
  if (!canvas || typeof window.Chart === 'undefined') return null;
  const id = canvas.id || Math.random().toString(36).slice(2);
  destroyChart(id);

  const theme = getThemeColors();
  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors || labels.map((_, i) => PALETTE[i % PALETTE.length]),
          borderRadius: 6,
          maxBarThickness: 28
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label(ctx) {
              return ` NT$ ${Math.round(Number(ctx.raw) || 0).toLocaleString('zh-TW')}`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            color: theme.textSecondary,
            callback(val) {
              return Number(val).toLocaleString('zh-TW');
            }
          },
          grid: { color: theme.border }
        },
        y: {
          ticks: { color: theme.textPrimary, font: { size: 13 } },
          grid: { display: false }
        }
      }
    }
  });

  chartRegistry.set(id, chart);
  return chart;
}
