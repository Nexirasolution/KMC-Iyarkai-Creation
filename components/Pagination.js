"use client";

export default function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;

  const base =
    "min-w-9 rounded-full border border-gold/30 px-3 py-2 text-xs font-semibold transition disabled:opacity-40";

  function goTo(next) {
    onChange(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <nav aria-label="Order pages" className="flex flex-wrap items-center justify-center gap-2">
      <button type="button" disabled={page === 1} onClick={() => goTo(page - 1)} className={`${base} bg-white text-forest`}>
        Previous
      </button>
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          aria-current={n === page ? "page" : undefined}
          onClick={() => goTo(n)}
          className={`${base} ${n === page ? "bg-forest text-ivory" : "bg-white text-forest"}`}
        >
          {n}
        </button>
      ))}
      <button type="button" disabled={page === totalPages} onClick={() => goTo(page + 1)} className={`${base} bg-white text-forest`}>
        Next
      </button>
    </nav>
  );
}