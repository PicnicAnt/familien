"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { strings } from "@/lib/strings";
import { deleteRecipe } from "../actions";

const t = strings.recipes;

export function DeleteRecipe({ id, dish }: { id: string; dish: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t.confirmDelete(dish))) return;
        startTransition(async () => {
          try {
            await deleteRecipe(id);
          } catch {
            window.alert(t.deleteFailed);
            return;
          }
          router.push("/recipes");
        });
      }}
      className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-stone-500 hover:bg-stone-100 hover:text-red-700 disabled:opacity-50"
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[1.5]">
        <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.5 9v4.5M11.5 9v4.5" />
      </svg>
      {t.delete}
    </button>
  );
}
