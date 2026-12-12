"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/* Colours are CSS variables, so every chart follows the active theme. */
const KIND_COLOR = { portal: "var(--series-1)", direct: "var(--series-2)", blocked: "var(--series-3)" } as const;
const KIND_LABEL = { portal: "Portal bookings", direct: "Direct stays", blocked: "Blocked by you" } as const;
type Kind = keyof typeof KIND_COLOR;
const KINDS: Kind[] = ["portal", "direct", "blocked"];

const pct = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;
const nf = new Intl.NumberFormat("en-IN");

export type MonthPoint = { key: string; label: string; year: number; portal: number; direct: number; blocked: number; available: number; occupancy: number; current: boolean; future: boolean };

/** Stacked monthly columns of closed unit-nights, scaled as a share of available nights. */
export function OccupancyColumns({ months }: { months: MonthPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(...months.map((month) => month.occupancy), 0);
  // Four even divisions of a clean maximum, so every tick is a round percentage.
  const scaleMax = [0.2, 0.4, 0.6, 0.8, 1].find((step) => peak <= step) ?? 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => fraction * scaleMax);
  const totals = KINDS.map((kind) => months.reduce((sum, month) => sum + month[kind], 0));
  const hovered = active === null ? null : months[active];
  const share = (nights: number, available: number) => (available ? nights / available / scaleMax : 0);

  return <div className="chart">
    <ul className="chart-legend" aria-label="Legend">
      {KINDS.map((kind, index) => <li key={kind}><i style={{ background: KIND_COLOR[kind] }} />{KIND_LABEL[kind]} <b>{nf.format(totals[index])}</b></li>)}
    </ul>
    <div className="col-chart" onMouseLeave={() => setActive(null)}>
      <div className="col-axis" aria-hidden>{ticks.map((tick) => <span key={tick} style={{ bottom: `${(tick / scaleMax) * 100}%` }}>{pct(tick)}</span>)}</div>
      <div className="col-plot">
        {ticks.map((tick, index) => <div key={tick} className={cn("col-grid", index === 0 && "base")} style={{ bottom: `${(tick / scaleMax) * 100}%` }} aria-hidden />)}
        <div className="col-bars" role="list" aria-label="Occupancy by month">
          {months.map((month, index) => {
            const closed = month.portal + month.direct + month.blocked;
            return <div key={month.key} role="listitem" tabIndex={0} className={cn("col", month.current && "current", active === index && "active")}
              aria-label={`${month.label} ${month.year}: ${pct(month.occupancy, 1)} closed, ${month.portal} portal, ${month.direct} direct, ${month.blocked} blocked nights`}
              onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)}>
              {closed ? <div className={cn("col-stack", month.future && "future")} style={{ height: `${Math.min(share(closed, month.available), 1) * 100}%` }}>
                {KINDS.filter((kind) => month[kind] > 0).map((kind) => <i key={kind} style={{ ["--c" as string]: KIND_COLOR[kind], flexGrow: month[kind] }} />)}
              </div> : <div className="col-empty" />}
              {month.current && closed ? <span className="col-value" style={{ bottom: `${Math.min(share(closed, month.available), 1) * 100}%` }}>{pct(month.occupancy)}</span> : null}
            </div>;
          })}
        </div>
        {hovered ? <div className="chart-tooltip" role="status" style={{ left: `clamp(0px, calc(${((active! + 0.5) / months.length) * 100}% - 90px), calc(100% - 190px))`, top: 0 }}>
          <strong>{hovered.label} {hovered.year}{hovered.current ? " · this month" : hovered.future ? " · on the books" : ""}</strong>
          <ul>{KINDS.map((kind) => <li key={kind}><i style={{ background: KIND_COLOR[kind] }} />{KIND_LABEL[kind]}<b>{nf.format(hovered[kind])}</b></li>)}</ul>
          <ul className="total"><li>Closed of available<b>{pct(hovered.occupancy, 1)}</b></li></ul>
        </div> : null}
      </div>
      <div className="col-labels" aria-hidden>{months.map((month) => <span key={month.key} className={month.current ? "current" : undefined}>{month.label}</span>)}</div>
    </div>
    <details className="chart-table">
      <summary>View as table</summary>
      <div className="table-scroll"><table className="data-table" data-nosort><thead><tr><th>Month</th><th className="num">Portal</th><th className="num">Direct</th><th className="num">Blocked</th><th className="num">Available</th><th className="num">Closed</th></tr></thead>
        <tbody>{months.map((month) => <tr key={month.key}><td>{month.label} {month.year}</td><td className="num">{month.portal}</td><td className="num">{month.direct}</td><td className="num">{month.blocked}</td><td className="num">{month.available}</td><td className="num">{pct(month.occupancy, 1)}</td></tr>)}</tbody></table></div>
    </details>
  </div>;
}

export type ChannelPoint = { name: string; kind: Kind; nights: number };

/** Part-to-whole of closed nights by source. Direct and blocked keep their column-chart colours. */
export function ChannelDonut({ channels }: { channels: ChannelPoint[] }) {
  const [active, setActive] = useState<string | null>(null);
  const portalColors = ["var(--series-1)", "var(--series-4)"];
  let portalIndex = 0;
  const slices: { name: string; nights: number; color: string }[] = [];
  let other = 0;
  for (const channel of channels) {
    if (channel.kind !== "portal") { slices.push({ name: channel.name, nights: channel.nights, color: KIND_COLOR[channel.kind] }); continue; }
    if (portalIndex < portalColors.length) slices.push({ name: channel.name, nights: channel.nights, color: portalColors[portalIndex++] });
    else other += channel.nights;
  }
  if (other) slices.push({ name: "Other portals", nights: other, color: "var(--series-other)" });
  slices.sort((left, right) => right.nights - left.nights);
  const total = slices.reduce((sum, slice) => sum + slice.nights, 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 3 : 0;
  let offset = 0;
  const focus = slices.find((slice) => slice.name === active);

  return <div className="donut-wrap">
    <div className="donut">
      <svg viewBox="0 0 148 148" role="img" aria-label={`Closed nights by source: ${slices.map((slice) => `${slice.name} ${slice.nights}`).join(", ")}`}>
        <circle className="track" cx="74" cy="74" r={radius} />
        {slices.map((slice) => {
          const length = (slice.nights / total) * circumference;
          const dash = Math.max(length - gap, 0.5);
          const element = <circle key={slice.name} className={cn("seg", active === slice.name && "active")} cx="74" cy="74" r={radius} stroke={slice.color} strokeDasharray={`${dash} ${circumference - dash}`} strokeDashoffset={-offset} onMouseEnter={() => setActive(slice.name)} onMouseLeave={() => setActive(null)} />;
          offset += length;
          return element;
        })}
      </svg>
      <div className="donut-center">{focus ? <><strong>{pct(focus.nights / total)}</strong><span>{focus.name}</span></> : <><strong>{nf.format(total)}</strong><span>closed nights</span></>}</div>
    </div>
    <ul className="donut-legend">
      {slices.map((slice) => <li key={slice.name} className={cn(active === slice.name && "active")} onMouseEnter={() => setActive(slice.name)} onMouseLeave={() => setActive(null)}>
        <i style={{ background: slice.color }} /><span title={slice.name}>{slice.name}</span><b>{nf.format(slice.nights)}</b><em>{pct(slice.nights / total)}</em>
      </li>)}
    </ul>
  </div>;
}
