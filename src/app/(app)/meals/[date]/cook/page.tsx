import { CookSkeleton } from "@/components/cook-skeleton";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getMealDay } from "@/lib/meals";
import { requireUser } from "@/lib/session";
import { CookingMode } from "./cooking-mode";

/** Cooking mode for one day: the dish, its ingredients and its steps, nothing else. */
export default function CookPage({ params }: PageProps<"/meals/[date]/cook">) {
  return (
    <Suspense fallback={<CookSkeleton />}>
      <CookContent params={params} />
    </Suspense>
  );
}

async function CookContent({ params }: Pick<PageProps<"/meals/[date]/cook">, "params">) {
  await requireUser();
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const day = await getMealDay(date);

  return (
    <CookingMode
      key={`${day.date}:${day.dish}`}
      date={day.date}
      backHref="/meals"
      dish={day.dish}
      ingredients={day.ingredients.map((item) => ({
        name: item.name,
        amount: item.amount ?? null,
        emoji: item.emoji ?? null,
      }))}
      recipe={day.recipe}
    />
  );
}
