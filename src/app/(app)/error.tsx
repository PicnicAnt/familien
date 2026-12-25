"use client";

import { useEffect } from "react";
import { strings } from "@/lib/strings";

const t = strings.pageError;

/** Something went wrong on a page (no connection, say): in Danish, with the app's menus still there. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
      <h1 className="text-xl font-semibold">{t.title}</h1>
      <p className="text-stone-600">{t.intro}</p>
      <button
        type="button"
        onClick={() => retry()}
        className="min-h-11 rounded-xl bg-lilac px-4 font-semibold text-night hover:bg-lilac/90"
      >
        {t.retry}
      </button>
    </div>
  );
}
