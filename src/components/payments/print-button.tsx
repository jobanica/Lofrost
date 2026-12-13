"use client";

/** Opens the phone's print / "Save as PDF" screen, so a receipt or statement can be sent on Messenger. */
export function PrintButton({ label = "Save as PDF / Print" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-brand-700 ring-1 ring-brand-600 active:bg-brand-50 print:hidden"
    >
      {label}
    </button>
  );
}
