import Link from "next/link";

const SECTIONS = [
  {
    href: "/admin/stops",
    title: "Zastávky",
    text: "Přidávání, úprava a mazání zastávek.",
  },
  {
    href: "/admin/lines",
    title: "Linky",
    text: "Linky, jejich trasy a pořadí zastávek.",
  },
  {
    href: "/admin/trips",
    title: "Spoje",
    text: "Spoje a jejich jízdní řády.",
  },
];

export default function AdminHomePage() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="text-2xl font-semibold text-brand-blue-dark">
        Administrace
      </h1>
      <p className="mt-2 text-brand-black/70">
        Vyberte, co chcete spravovat.
      </p>

      <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {SECTIONS.map((section) => (
          <li key={section.href}>
            <Link
              href={section.href}
              className="block h-full rounded-xl border border-brand-blue/15 p-5 transition hover:border-brand-blue/40 hover:shadow-md"
            >
              <h2 className="text-lg font-semibold text-brand-blue-dark">
                {section.title}
              </h2>
              <p className="mt-1 text-sm text-brand-black/70">{section.text}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
