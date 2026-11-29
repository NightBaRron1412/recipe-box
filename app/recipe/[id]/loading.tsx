export default function Loading() {
  return (
    <div aria-busy="true" aria-label="جارٍ التحميل">
      <div className="page recipe-layout" style={{ paddingInline: 0 }}>
        <div className="skeleton recipe-hero" style={{ borderRadius: 0 }} />
        <div style={{ paddingInline: "var(--page-pad)", paddingTop: 20 }}>
          <div className="skeleton" style={{ height: 32, width: "70%" }} />
          <div className="skeleton" style={{ height: 16, width: "35%", marginTop: 8 }} />
          <div className="skeleton" style={{ height: 64, marginTop: 20 }} />
          <div className="skeleton" style={{ height: 52, marginTop: 20, borderRadius: 14 }} />
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 20, marginTop: 20, width: `${90 - i * 7}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
