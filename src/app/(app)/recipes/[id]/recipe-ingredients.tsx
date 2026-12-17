"use client";

import { ServingsStepper, useServings } from "@/components/servings-stepper";
import { parseServings, scaleAmount } from "@/lib/servings";
import { strings } from "@/lib/strings";

const t = strings.recipes;

type Ingredient = { name: string; amount: string | null; emoji: string | null };

/** The ingredients, with amounts for as many people as chosen. */
export function RecipeIngredients({
  dish,
  servings,
  ingredients,
}: {
  dish: string;
  servings: string | null;
  ingredients: Ingredient[];
}) {
  const base = parseServings(servings);
  const [count, setCount] = useServings(dish, base);
  const factor = base && count ? count / base : 1;

  return (
    <>
      {base && count ? (
        <ServingsStepper count={count} base={base} onChange={setCount} />
      ) : (
        servings && <p className="text-sm text-stone-500">{servings}</p>
      )}
      {ingredients.length === 0 ? (
        <p className="text-sm text-stone-500">{t.noIngredients}</p>
      ) : (
        <ul className="divide-y divide-stone-200">
          {ingredients.map((item) => (
            <li key={item.name} className="flex items-baseline gap-3 py-2">
              <span className="w-24 shrink-0 text-sm text-stone-500 tabular-nums">
                {item.amount && scaleAmount(item.amount, factor)}
              </span>
              <span className="text-stone-900">
                {item.name}
                {item.emoji && <span className="ml-1.5">{item.emoji}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
