"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Download, FileUp, RotateCcw } from "lucide-react";
import { buildGuestCandidates, guestFields, guestTemplateCsv, parseCsv, suggestMapping, type ColumnTarget } from "@/lib/operations/csv";
import { guestSchema } from "@/lib/validations/operations";
import { importGuests } from "./actions";

const maxRows = 10_000;
const batchSize = 250;
type Parsed = { fileName: string; headers: string[]; rows: string[][] };
type Summary = { created: number; updated: number; unchanged: number; errors: Array<{ row: number; message: string }>; failedBatches: number };

export function GuestImporter() {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<ColumnTarget[]>([]);
  const [fileError, setFileError] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    setFileError(""); setSummary(null); setParsed(null);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setFileError("The file is larger than 10 MB. Split it into smaller files."); return; }
    if (!/\.(csv|txt|tsv)$/i.test(file.name)) { setFileError("Choose a .csv file. In Excel or Google Sheets use File → Download / Save as → CSV."); return; }
    const table = parseCsv(await file.text());
    if (table.length < 2) { setFileError("The file needs a header row and at least one guest row."); return; }
    const [headers, ...rows] = table;
    if (rows.length > maxRows) { setFileError(`The file has ${rows.length.toLocaleString()} rows; import at most ${maxRows.toLocaleString()} at a time.`); return; }
    setParsed({ fileName: file.name, headers, rows });
    setMapping(suggestMapping(headers));
  };

  const candidates = useMemo(() => (parsed ? buildGuestCandidates(parsed.rows, mapping, parsed.headers) : []), [parsed, mapping]);
  const checks = useMemo(() => candidates.map((candidate) => ({ row: candidate.row, result: guestSchema.safeParse(candidate.data) })), [candidates]);
  const invalid = checks.filter((check) => !check.result.success);
  const hasName = mapping.includes("fullName") || mapping.includes("firstName") || mapping.includes("lastName");

  const run = async () => {
    const valid = candidates.filter((_, index) => checks[index].result.success);
    const totals: Summary = { created: 0, updated: 0, unchanged: 0, errors: invalid.map((check) => ({ row: check.row, message: check.result.error?.issues[0]?.message ?? "Invalid row" })), failedBatches: 0 };
    setProgress({ done: 0, total: valid.length });
    for (let start = 0; start < valid.length; start += batchSize) {
      const batch = valid.slice(start, start + batchSize);
      const response = await importGuests(batch);
      if (response.ok && response.result) {
        totals.created += response.result.created; totals.updated += response.result.updated; totals.unchanged += response.result.unchanged; totals.errors.push(...response.result.errors);
      } else {
        totals.failedBatches += 1;
        totals.errors.push({ row: batch[0].row, message: `Rows ${batch[0].row}–${batch[batch.length - 1].row} were not saved: ${response.error ?? "error"}` });
      }
      setProgress({ done: Math.min(start + batchSize, valid.length), total: valid.length });
    }
    totals.errors.sort((left, right) => left.row - right.row);
    setSummary(totals);
    setProgress(null);
  };

  const reset = () => { setParsed(null); setSummary(null); setMapping([]); if (input.current) input.current.value = ""; };
  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${guestTemplateCsv}`)}`;

  if (summary) return <section className="card panel">
    <h2>Import finished</h2><p>{parsed?.fileName}</p>
    <div className="money-summary"><div><span>New guests</span><strong className="positive-text">{summary.created}</strong></div><div><span>Existing guests updated</span><strong>{summary.updated}</strong></div><div><span>Already up to date</span><strong>{summary.unchanged}</strong></div></div>
    {summary.errors.length ? <div className="conflict-box"><strong>{summary.errors.length} row{summary.errors.length === 1 ? "" : "s"} skipped</strong><ul>{summary.errors.slice(0, 50).map((error) => <li key={`${error.row}-${error.message}`}>Row {error.row}: {error.message}</li>)}</ul>{summary.errors.length > 50 ? <p>…and {summary.errors.length - 50} more.</p> : null}</div> : <div className="conflict-box ok">Every row was imported.</div>}
    <div className="inline-actions" style={{ marginTop: 14 }}><button type="button" className="button button-secondary" onClick={reset}><RotateCcw size={15} />Import another file</button><Link className="button button-primary" href="/guests">View guests</Link></div>
  </section>;

  return <div className="ops-stack">
    <section className="card panel">
      <div className="panel-head"><div><h2>1. Choose your file</h2><p>Export your previous guests from Excel, Google Sheets, or another system as CSV. Only a name is required; matching is by email or phone, so importing the same file twice will not create duplicates.</p></div><a className="button button-ghost button-sm" href={template} download="sarion-guests-template.csv"><Download size={14} />Template</a></div>
      <label className="button button-primary" style={{ cursor: "pointer" }}><FileUp size={16} />{parsed ? "Choose a different file" : "Choose CSV file"}<input ref={input} type="file" accept=".csv,.txt,.tsv,text/csv" hidden onChange={(event) => onFile(event.target.files?.[0])} /></label>
      {parsed ? <p className="muted" style={{ margin: "10px 0 0" }}>{parsed.fileName}: {parsed.rows.length.toLocaleString()} rows, {parsed.headers.length} columns</p> : null}
      {fileError ? <p className="field-error" role="alert" style={{ fontSize: 13 }}>{fileError}</p> : null}
    </section>

    {parsed ? <section className="card table-card">
      <div className="panel" style={{ paddingBottom: 6 }}><h2>2. Check the columns</h2><p>Columns we did not recognise are added to the guest&apos;s notes, so past-stay details are kept. Choose “Ignore” to leave a column out.</p></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Your column</th><th>Saved as</th><th>Example</th></tr></thead><tbody>
        {parsed.headers.map((header, column) => <tr key={`${header}-${column}`}><td><strong>{header || `Column ${column + 1}`}</strong></td><td><select className="select" aria-label={`Field for ${header}`} value={mapping[column]} onChange={(event) => setMapping((current) => current.map((value, index) => (index === column ? (event.target.value as ColumnTarget) : value)))}>{Object.entries(guestFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}<option value="extra">Add to notes</option><option value="ignore">Ignore</option></select></td><td className="muted">{parsed.rows.find((row) => row[column])?.[column]?.slice(0, 60) ?? ""}</td></tr>)}
      </tbody></table></div>
    </section> : null}

    {parsed ? <section className="card table-card">
      <div className="panel" style={{ paddingBottom: 6 }}><h2>3. Preview</h2><p>First 5 guests as they will be saved.</p></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Row</th><th>Name</th><th>Phone</th><th>Email</th><th>City / country</th><th>Notes</th></tr></thead><tbody>
        {candidates.slice(0, 5).map((candidate) => <tr key={candidate.row}><td className="muted">{candidate.row}</td><td>{candidate.data.fullName ?? <span className="danger-text">missing</span>}</td><td>{candidate.data.phone ?? ""}</td><td>{candidate.data.email ?? ""}</td><td>{[candidate.data.city, candidate.data.country].filter(Boolean).join(", ")}</td><td className="muted" style={{ whiteSpace: "pre-line", maxWidth: 320 }}>{candidate.data.notes?.slice(0, 160) ?? ""}</td></tr>)}
      </tbody></table></div>
      <div className="panel">
        {!hasName ? <div className="conflict-box">Choose which column holds the guest&apos;s name (Full name, or First name / Last name).</div>
          : invalid.length ? <div className="conflict-box"><strong>{invalid.length} row{invalid.length === 1 ? "" : "s"} will be skipped</strong><ul>{invalid.slice(0, 8).map((check) => <li key={check.row}>Row {check.row}: {check.result.error?.issues[0]?.message}</li>)}</ul></div>
            : <div className="conflict-box ok">All {candidates.length.toLocaleString()} rows look valid.</div>}
        <div className="inline-actions" style={{ marginTop: 14 }}>
          {progress ? <span className="muted">Importing {progress.done.toLocaleString()} of {progress.total.toLocaleString()}…</span> : null}
          <button type="button" className="button button-secondary" onClick={reset} disabled={Boolean(progress)}>Cancel</button>
          <button type="button" className="button button-primary" onClick={run} disabled={!hasName || Boolean(progress) || candidates.length === invalid.length}>{progress ? "Importing…" : `Import ${(candidates.length - invalid.length).toLocaleString()} guests`}</button>
        </div>
      </div>
    </section> : null}
  </div>;
}
