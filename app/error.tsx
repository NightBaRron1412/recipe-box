"use client";

import Link from "next/link";
import { Icon } from "./Icon";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="page notfound" role="alert">
      <Icon name="alert" size={44} />
      <h1>تعذّر تحميل الصفحة</h1>
      <p className="muted">قد يكون الاتصال ضعيفًا. حاول مرة أخرى.</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-primary" onClick={reset}>
          إعادة المحاولة
        </button>
        <Link className="btn btn-secondary" href="/">
          الرئيسية
        </Link>
      </div>
    </div>
  );
}
