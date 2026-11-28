export default function Loading() {
  return (
    <div className="page" aria-busy="true" aria-label="جارٍ التحميل">
      <div className="skeleton" style={{ width: 160, height: 34, marginTop: 40 }} />
      <div className="skeleton" style={{ height: 48, marginTop: 20, borderRadius: 999 }} />
      <div className="grid" style={{ marginTop: 28 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i}>
            <div className="skeleton" style={{ aspectRatio: "4 / 5", borderRadius: 14 }} />
            <div className="skeleton" style={{ height: 16, width: "80%", marginTop: 10 }} />
            <div className="skeleton" style={{ height: 12, width: "45%", marginTop: 6 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
