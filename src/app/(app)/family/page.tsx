import { getFamilyMembers } from "@/lib/family";
import { Fresh } from "@/components/fresh";
import { strings } from "@/lib/strings";
import { PreferencesForm } from "./preferences-form";
import { Suspense } from "react";
import FamilyLoading from "./loading";
import { requireUser } from "@/lib/session";
import { isActivityId } from "@/lib/activities";
import { isLookId } from "@/lib/looks";

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function FamilyPage() {
  return (
    <Suspense fallback={<FamilyLoading />}>
      <FamilyContent />
    </Suspense>
  );
}

async function FamilyContent() {
  await requireUser();
  const family = await getFamilyMembers();

  return (
    <div className="space-y-4">
      <Fresh />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{strings.family.title}</h1>
        <p className="text-sm text-stone-800">{strings.family.intro}</p>
      </div>
      {/* One card, a row per member, like the documentation page. Not clipped, so a member's
          open dropdown can reach past the card's edge. */}
      <div className="divide-y divide-stone-200 rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {family.map((member) => (
          <PreferencesForm
            // A fresh copy of the page (see RefreshIfStale) shows the saved preferences.
            key={`${member.id}:${member.foodAvoids}:${member.foodLikes}:${member.favoriteDishes}:${member.activities}:${member.looks}:${member.heightCm}:${member.color}`}
            member={{
              id: member.id,
              name: member.name,
              color: member.color,
              foodAvoids: member.foodAvoids,
              foodLikes: member.foodLikes,
              favoriteDishes: member.favoriteDishes,
              activities: member.activities.filter(isActivityId),
              looks: member.looks.filter(isLookId),
              heightCm: member.heightCm,
            }}
          />
        ))}
      </div>
    </div>
  );
}
