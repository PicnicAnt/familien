import type { ReactNode } from "react";
import { PageIcon, type PageIconName } from "@/components/page-icons";

export function Card({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  /** The icon of the page the card is from (or a list's own), as in the menu. */
  icon?: PageIconName | ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-3xl bg-night/60 p-5 ring-1 ring-[rgba(255,255,255,0.1)] backdrop-blur-md">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-lg font-bold">
          {icon && (
            <span aria-hidden className="flex shrink-0 text-lilac">
              {typeof icon === "string" ? <PageIcon page={icon as PageIconName} size={20} /> : icon}
            </span>
          )}
          <span className="min-w-0 break-words">{title}</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
