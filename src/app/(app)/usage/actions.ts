"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { setAiBalance } from "@/lib/ai-usage";
import { requireAdmin } from "@/lib/session";

const amount = z.coerce.number().finite().min(0).max(100_000);

/** "Gem" under Tilbage: the balance as the Anthropic Console shows it now (USD, "12,34" or "12.34"). */
export async function saveAiBalance(formData: FormData): Promise<void> {
  await requireAdmin();
  const raw = String(formData.get("balance") ?? "").replace(/\s|\$/g, "").replace(",", ".");
  const parsed = amount.safeParse(raw);
  if (!parsed.success) return;
  await setAiBalance(parsed.data);
  revalidatePath("/usage");
}
