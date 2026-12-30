import Link from "next/link";
import { NOTICES, type NoticeDefinition } from "@/lib/restrictions";
import { todayInCampus } from "@/lib/time";

export const dynamic = "force-dynamic";

const formatDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}. ${m}. ${y}, ${iso.slice(11, 16)}`;
};

export default function NoticesPage() {
  const today = todayInCampus();
  const groups = [
    { title: "Aktuální", items: NOTICES.filter((n) => n.valid_from.slice(0, 10) <= today && (!n.valid_to || n.valid_to.slice(0, 10) >= today)) },
    { title: "Plánovaná", items: NOTICES.filter((n) => n.valid_from.slice(0, 10) > today) },
    { title: "Ukončená", items: NOTICES.filter((n) => n.valid_to && n.valid_to.slice(0, 10) < today) },
  ];

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-2xl font-semibold text-brand-blue-dark">Dopravní novinky</h1>
      {groups.map((group) => (
        <section key={group.title} className="mt-8">
          <h2 className="text-lg font-semibold text-brand-blue-dark">{group.title} omezení</h2>
          {group.items.length === 0 ? (
            <p className="mt-2 text-sm text-brand-black/60">Žádná.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {group.items.map((n) => (
                <NoticeCard key={n.id} notice={n} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function NoticeCard({ notice }: { notice: NoticeDefinition }) {
  return (
    <li className="rounded-xl border border-brand-blue/15 p-4">
      <h3 className="font-semibold text-brand-black">{notice.title}</h3>
      <p className="mt-1 text-sm text-brand-black/60">
        {formatDate(notice.valid_from)} – {notice.valid_to ? formatDate(notice.valid_to) : "do odvolání"}
      </p>
      <p className="mt-2 text-sm text-brand-black/80">{notice.message}</p>
      <p className="mt-2 text-sm">
        <span className="font-medium">Linky:</span> {notice.lineNumbers.join(", ")}
        <br />
        <span className="font-medium">Zastávky:</span> {notice.stopNames.join(", ")}
      </p>
      {notice.code === "night_closure" && (
        <p className="mt-2 text-sm">
          <Link href="/lines" className="font-medium text-brand-blue hover:underline">
            Jízdní řády linek →
          </Link>
        </p>
      )}
    </li>
  );
}
