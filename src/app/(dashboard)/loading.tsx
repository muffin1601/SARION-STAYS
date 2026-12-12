export default function Loading() {
  return <div className="skeleton-page" aria-busy="true" aria-label="Loading">
    <div className="skeleton-head"><div className="skeleton" style={{ width: 120, height: 12 }} /><div className="skeleton" style={{ width: 280, height: 30 }} /></div>
    <div className="skeleton-row">{[0, 1, 2, 3].map((key) => <div key={key} className="skeleton" style={{ height: 116, borderRadius: 16 }} />)}</div>
    <div className="skeleton-split"><div className="skeleton" style={{ height: 340, borderRadius: 16 }} /><div className="skeleton" style={{ height: 340, borderRadius: 16 }} /></div>
  </div>;
}
