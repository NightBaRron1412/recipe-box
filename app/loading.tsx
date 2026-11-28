export default function Loading() {
  return (
    <div className="page" aria-busy="true" aria-label="جارٍ التحميل">
      <div style={{ paddingTop: 40 }}>
        <div className="skeleton" style={{ width: 140, height: 14 }} />
        <div className="skeleton" style={{ width: "60%", maxWidth: 360, height: 36, marginTop: 10 }} />
        <div className="skeleton" style={{ maxWidth: 560, height: 48, marginTop: 18, borderRadius: 999 }} />
      </div>
      <div className="skeleton" style={{ height: 300, marginTop: 26, borderRadius: 20 }} />
      <div className="grid" style={{ marginTop: 36 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <div className="skeleton" style={{ aspectRatio: "4 / 5", borderRadius: 14 }} />
            <div className="skeleton" style={{ height: 16, width: "80%", marginTop: 10 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
