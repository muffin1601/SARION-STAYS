"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, Check, Copy, X } from "lucide-react";

/**
 * Promise-based replacements for window.confirm / window.prompt, rendered as
 * accessible in-app dialogs. Mount <DialogHost /> once (the app shell does).
 */
type Base = { title: string; message?: string };
type ConfirmRequest = Base & { kind: "confirm"; confirmLabel?: string; danger?: boolean; resolve: (value: boolean) => void };
type TextRequest = Base & { kind: "text"; label?: string; placeholder?: string; required?: boolean; confirmLabel?: string; resolve: (value: string | null) => void };
type CopyRequest = Base & { kind: "copy"; value: string; resolve: () => void };
type Request = ConfirmRequest | TextRequest | CopyRequest;

let current: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const open = (request: Request) => {
  if (current?.kind === "confirm") current.resolve(false);
  else if (current?.kind === "text") current.resolve(null);
  else current?.resolve();
  current = request; emit();
};
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const askConfirm = (options: Omit<ConfirmRequest, "kind" | "resolve">) => new Promise<boolean>((resolve) => open({ ...options, kind: "confirm", resolve }));
export const askText = (options: Omit<TextRequest, "kind" | "resolve">) => new Promise<string | null>((resolve) => open({ ...options, kind: "text", resolve }));
export const showCopyValue = (options: Omit<CopyRequest, "kind" | "resolve">) => new Promise<void>((resolve) => open({ ...options, kind: "copy", resolve }));

export function DialogHost() {
  const request = useSyncExternalStore(subscribe, () => current, () => null);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState<Request | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const returnFocus = useRef<Element | null>(null);

  if (shown !== request) { setShown(request); setText(""); setCopied(false); }

  const close = (value?: boolean | string | null) => {
    if (!request) return;
    if (request.kind === "confirm") request.resolve(Boolean(value));
    else if (request.kind === "text") request.resolve(typeof value === "string" ? value : null);
    else request.resolve();
    current = null; emit();
    (returnFocus.current as HTMLElement | null)?.focus?.();
  };

  useEffect(() => {
    if (!request) return;
    returnFocus.current = document.activeElement;
    focusRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); close(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  if (!request) return null;
  const canSubmit = request.kind !== "text" || !request.required || text.trim().length > 0;
  const copy = () => { void navigator.clipboard?.writeText((request as CopyRequest).value).then(() => setCopied(true)).catch(() => undefined); };

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(null); }}>
    <form className="modal modal-sm" role={request.kind === "confirm" ? "alertdialog" : "dialog"} aria-modal="true" aria-labelledby="dialog-title" aria-describedby={request.message ? "dialog-message" : undefined}
      onSubmit={(event) => { event.preventDefault(); if (!canSubmit) return; close(request.kind === "text" ? text.trim() : true); }}>
      <div className="modal-head">
        {request.kind === "confirm" && request.danger ? <span className="modal-icon danger"><AlertTriangle size={18} /></span> : null}
        <div><h2 id="dialog-title">{request.title}</h2>{request.message ? <p id="dialog-message">{request.message}</p> : null}</div>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => close(null)}><X size={16} /></button>
      </div>
      {request.kind === "text" ? <div className="modal-body field">
        <label htmlFor="dialog-text">{request.label ?? "Details"}{request.required ? <span className="req" aria-hidden> *</span> : null}</label>
        <textarea id="dialog-text" ref={(node) => { focusRef.current = node; }} value={text} onChange={(event) => setText(event.target.value)} placeholder={request.placeholder} maxLength={1000} rows={3} />
      </div> : null}
      {request.kind === "copy" ? <div className="modal-body">
        <div className="copy-field"><input readOnly value={request.value} aria-label="Link" onFocus={(event) => event.currentTarget.select()} ref={(node) => { focusRef.current = node; }} /><button type="button" className="button button-secondary button-sm" onClick={copy}>{copied ? <><Check size={14} />Copied</> : <><Copy size={14} />Copy</>}</button></div>
      </div> : null}
      <div className="modal-foot">
        {request.kind === "copy" ? <button className="button button-primary" type="submit">Done</button> : <>
          <button type="button" className="button button-secondary" onClick={() => close(null)}>Cancel</button>
          <button type="submit" className={`button ${request.kind === "confirm" && request.danger ? "button-danger-solid" : "button-primary"}`} disabled={!canSubmit} ref={(node) => { if (request.kind === "confirm") focusRef.current = node; }}>{request.confirmLabel ?? "Confirm"}</button>
        </>}
      </div>
    </form>
  </div>;
}
