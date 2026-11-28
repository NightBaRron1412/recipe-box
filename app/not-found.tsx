import Link from "next/link";
import { Icon } from "./Icon";

export default function NotFound() {
  return (
    <div className="page notfound">
      <Icon name="book" size={44} />
      <h1>الصفحة غير موجودة</h1>
      <p className="muted">ربما حُذفت هذه الوصفة، أو أن الرابط غير صحيح.</p>
      <Link href="/recipes" className="btn btn-primary">
        كل الوصفات
      </Link>
    </div>
  );
}
