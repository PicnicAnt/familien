import "server-only";
import type { AiFeature } from "@/lib/ai-usage";
import { SYSTEM_PROMPT as SORT_ITEMS } from "@/lib/categorize";
import { SYSTEM_PROMPT as DINNER_OFFERS } from "@/lib/dinner-offers";
import { SYSTEM_PROMPT as SCAN_INVENTORY } from "@/lib/inventory-photo-reader";
import { PROMPT as VOICE_LIST } from "@/lib/list-voice";
import { INGREDIENT_RULES, SYSTEM_PROMPT as SUGGEST_MEALS } from "@/lib/meal-planner";
import { SYSTEM_PROMPT as OFFER_MATCHING } from "@/lib/offer-matching";
import { SYSTEM_PROMPT as OFFER_PRICES } from "@/lib/offer-prices";
import { SYSTEM_PROMPT as SCAN_PLAN } from "@/lib/plan-photo-reader";
import { PROMPT as LINK_PRICE } from "@/lib/page-price";
import { ADAPT_PROMPT, SEARCH_PROMPT } from "@/lib/recipe-finder";
import { PROMPT as VOICE_RECIPE } from "@/lib/recipe-voice";
import { MATCH_PROMPT } from "@/lib/recipes";
import { DRAWING_PROMPT } from "@/lib/recipe-drawing";
import { SYSTEM_PROMPT as SCAN_WISHES } from "@/lib/wish-photo-reader";
import { RATING_PROMPT, SYSTEM_PROMPT as FIND_SHOP } from "@/lib/wish-shop-finder";

export type AiPrompt = {
  /** Which call it is, when a feature makes more than one. */
  label?: string;
  /** The prompt as the code sends it. */
  text: string;
  /** What is sent with it on each call (in Danish). */
  sentWith: string;
};

/**
 * The prompts each AI feature sends Claude, for Dokumentation. Taken from the code itself, so
 * the page always shows what is really sent.
 */
export const AI_PROMPTS: Partial<Record<AiFeature, AiPrompt[]>> = {
  "suggest-meals": [
    {
      text: SUGGEST_MEALS,
      sentWith:
        "Familien (hvem der spiser hvad), ugens tilbud til aftensmad, dagene med hvem der er hjemme og tiden, retter fra de sidste 14 dage, gemte opskrifter med stjerner og varerne på Inventar.",
    },
  ],
  "find-recipe": [
    { label: "Er det en gemt opskrift?", text: MATCH_PROMPT, sentWith: "Retten og de gemte opskrifters navne." },
    { label: "Søg på nettet", text: SEARCH_PROMPT, sentWith: "Retten, beskrivelsen, tiden, opskrifter der skal undgås og varerne på Inventar." },
    { label: "Tilpas opskriften", text: ADAPT_PROMPT, sentWith: "Opskriften fra siden (ingredienser, trin, antal personer) og ugens tilbud." },
  ],
  "voice-recipe": [{ text: VOICE_RECIPE, sentWith: "Opskriften, som den står, og beskeden." }],
  "recipe-drawing": [{ text: DRAWING_PROMPT, sentWith: "Rettens navn og beskrivelse." }],
  "voice-list": [{ text: VOICE_LIST, sentWith: "Hvilken slags liste det er, punkterne med numre og beskeden." }],
  "dinner-offers": [{ text: DINNER_OFFERS, sentWith: "Ugens tilbud, nummereret." }],
  "find-shop": [{ text: FIND_SHOP, sentWith: "Ønsket og et eventuelt link." }],
  "link-price": [{ text: LINK_PRICE, sentWith: "Teksten fra butikkens side." }],
  "shop-rating": [{ text: RATING_PROMPT, sentWith: "Adressen på butikkens Trustpilot-side." }],
  "scan-wishes": [{ text: SCAN_WISHES, sentWith: "Billedet." }],
  "scan-inventory": [{ text: SCAN_INVENTORY, sentWith: "Billedet." }],
  "scan-plan": [{ text: SCAN_PLAN, sentWith: "Billedet, dagens dato, familiens navne og de navne, der allerede står i planen." }],
  "sort-items": [{ text: SORT_ITEMS, sentWith: "De varer, appen ikke kender i forvejen." }],
  "offer-matching": [{ text: OFFER_MATCHING, sentWith: "Ugens tilbud og varerne på indkøbslisten." }],
  "offer-prices": [{ text: OFFER_PRICES, sentWith: "Tilbuddene uden kendt normalpris." }],
  "find-ingredients": [
    {
      text: `${SUGGEST_MEALS}\n\n${INGREDIENT_RULES}`,
      sentWith: "Familien, ugens tilbud og den ret, familien selv har valgt.",
    },
  ],
};
