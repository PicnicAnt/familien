import { getFamilyMembers } from "@/lib/family";
import { Fresh } from "@/components/fresh";
import { strings } from "@/lib/strings";
import { PreferencesForm } from "./preferences-form";

export default async function FamilyPage() {
  const family = await getFamilyMembers();

  return (
    <div className="space-y-4">
      <Fresh />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{strings.family.title}</h1>
        <p className="text-sm text-stone-500">{strings.family.intro}</p>
      </div>
      {family.map((member) => (
        <PreferencesForm
          // A fresh copy of the page (see RefreshIfStale) shows the saved preferences.
          key={`${member.id}:${member.foodAvoids}:${member.foodLikes}:${member.favoriteDishes}`}
          member={{
            id: member.id,
            name: member.name,
            color: member.color,
            foodAvoids: member.foodAvoids,
            foodLikes: member.foodLikes,
            favoriteDishes: member.favoriteDishes,
          }}
        />
      ))}
    </div>
  );
}
