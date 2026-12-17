import Link from "next/link";
import { strings } from "@/lib/strings";

/** The back chip above a recipe page. */
export function BackToRecipes({ href, label = strings.recipes.back }: { href: string; label?: string }) {
  return (
    <Link href={href} className="sky-chip inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm">
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2">
        <path d="M12.5 4.5L7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label}
    </Link>
  );
}
