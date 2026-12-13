import { getFamilyMembers } from "@/lib/family";
import { strings } from "@/lib/strings";
import { PreferencesForm } from "./preferences-form";

export default async function FamilyPage() {
  const family = await getFamilyMembers();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{strings.family.title}</h1>
        <p className="text-sm text-stone-500">{strings.family.intro}</p>
      </div>
      {family.map((member) => (
        <PreferencesForm
          key={member.id}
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
