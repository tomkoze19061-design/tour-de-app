// Dočasný obsah sekce administrace, dokud ji nedoplní další úkol fáze.
export default function AdminPlaceholder({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="text-2xl font-semibold text-brand-blue-dark">{title}</h1>
      <p className="mt-2 text-brand-black/70">
        Tuto sekci administrace teprve připravujeme.
      </p>
    </div>
  );
}
