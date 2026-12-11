"use client";
import { useState } from 'react';

// Single-series daily bar chart (one hue, no legend). Thin bars with rounded
// data ends on a recessive baseline, 2px gaps, hover/focus tooltip per bar
// with a hit target taller than the mark, and a table view for accessibility.
export default function BarChart({ data, valueKey, label, height = 180, format = value => value.toLocaleString('en-IN') }) {
  const [active, setActive] = useState(null);
  const [showTable, setShowTable] = useState(false);
  if (!data?.length) return <p className="nw-muted">No data for this period yet.</p>;
  const max = Math.max(1, ...data.map(row => row[valueKey] || 0));
  const width = 640;
  const pad = { top: 12, bottom: 22, left: 4, right: 4 };
  const plotH = height - pad.top - pad.bottom;
  const slot = (width - pad.left - pad.right) / data.length;
  const barW = Math.max(2, Math.min(18, slot - 2));
  const total = data.reduce((sum, row) => sum + (row[valueKey] || 0), 0);
  const tickEvery = Math.ceil(data.length / 6);
  const point = active != null ? data[active] : null;
  return <figure className="nw-chart">
    <figcaption className="nw-chart__cap"><span>{label}</span><strong>{format(total)}</strong></figcaption>
    <div className="nw-chart__wrap">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: ${format(total)} in total over ${data.length} days`} preserveAspectRatio="none" onMouseLeave={() => setActive(null)}>
        <line x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom} className="nw-chart__axis" />
        <line x1={pad.left} x2={width - pad.right} y1={pad.top} y2={pad.top} className="nw-chart__grid" />
        {data.map((row, index) => {
          const value = row[valueKey] || 0;
          const h = value ? Math.max(2, value / max * plotH) : 0;
          const x = pad.left + index * slot + (slot - barW) / 2;
          const y = height - pad.bottom - h;
          const r = Math.min(4, barW / 2, h);
          return <g key={row.day} onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} tabIndex={0} aria-label={`${row.day}: ${format(value)}`}>
            <rect x={pad.left + index * slot} y={pad.top} width={slot} height={plotH} fill="transparent" />
            {h > 0 && <path className={`nw-chart__bar${active === index ? ' is-active' : ''}`} d={`M${x},${height - pad.bottom} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${height - pad.bottom} Z`} />}
            {index % tickEvery === 0 && <text x={x + barW / 2} y={height - 6} className="nw-chart__tick" textAnchor="middle">{row.day.slice(5)}</text>}
          </g>;
        })}
      </svg>
      {point && <div className="nw-chart__tip" style={{ left: `${((active + 0.5) / data.length) * 100}%` }} role="status"><span>{new Date(`${point.day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span><strong>{format(point[valueKey] || 0)}</strong></div>}
    </div>
    <button type="button" className="nw-link nw-small" onClick={() => setShowTable(value => !value)}>{showTable ? 'Hide table' : 'Show as table'}</button>
    {showTable && <div className="nw-table-wrap"><table className="nw-table"><thead><tr><th>Date</th><th>{label}</th></tr></thead><tbody>{data.map(row => <tr key={row.day}><td>{row.day}</td><td>{format(row[valueKey] || 0)}</td></tr>)}</tbody></table></div>}
  </figure>;
}

// Pads a sparse daily series so every day in the range appears (zero-filled).
export function fillDays(rows, from, to) {
  const byDay = new Map((rows || []).map(row => [row.day, row]));
  const out = [];
  for (let date = new Date(`${from}T00:00:00Z`); date <= new Date(`${to}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1)) {
    const day = date.toISOString().slice(0, 10);
    out.push(byDay.get(day) || { day });
  }
  return out;
}
