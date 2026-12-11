export default function Loading() {
  return <div className="skeleton-page" aria-busy="true" aria-label="Loading">
    <div><div className="skeleton" style={{ width: 120, height: 12, marginBottom: 10 }} /><div className="skeleton" style={{ width: 260, height: 28 }} /></div>
    <div className="skeleton-row">{[0, 1, 2, 3].map((key) => <div key={key} className="skeleton" style={{ height: 104 }} />)}</div>
    <div className="skeleton" style={{ height: 320 }} />
  </div>;
}
