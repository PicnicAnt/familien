import { Suspense } from "react";
import { CardSkeleton } from "@/components/skeleton";
import { requireAdmin } from "@/lib/session";

/** Indstillinger and the pages under it are for admins only; others go to the front page. */
export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <Suspense fallback={<CardSkeleton lines={3} />}>
      <AdminOnly>{children}</AdminOnly>
    </Suspense>
  );
}

async function AdminOnly({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return children;
}
