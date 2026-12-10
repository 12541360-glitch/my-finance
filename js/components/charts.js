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

export function renderLineChart(canvas, { labels, values, label = '淨資產（TWD）' }) {
  if (!canvas || typeof window.Chart === 'undefined') return null;
  const id = canvas.id || Math.random().toString(36).slice(2);
  destroyChart(id);

  const theme = getThemeColors();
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
          ticks: {
            color: theme.textSecondary,
            callback(val) {
              const n = Number(val);
              if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(1)}萬`;
              return n.toLocaleString('zh-TW');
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
