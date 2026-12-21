import { Suspense } from "react";
import { CardSkeleton } from "@/components/skeleton";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { SubpageHeader } from "../subpage-header";
import { listAccess } from "./actions";
import { AccessManager } from "./access-manager";

/** Adgang: who can log in (the allowlist). Admins give and take access, and make others admin. */
export default function AccessPage() {
  return (
    <div className="space-y-3">
      <SubpageHeader title={strings.settings.accessTitle} intro={strings.settings.accessIntro} icon="access" />
      {/* The frame shows at once; the list waits for the login check. */}
      <Suspense fallback={<CardSkeleton lines={3} />}>
        <AccessContent />
      </Suspense>
    </div>
  );
}

async function AccessContent() {
  const [user, entries] = await Promise.all([requireUser(), listAccess()]);
  return <AccessManager initial={entries} canManage={user.isAdmin} />;
}
