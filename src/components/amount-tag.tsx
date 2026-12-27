/** How much of an item, set apart from its name: "3 l". */
export function AmountTag({ amount }: { amount: string }) {
  return (
    <span className="shrink-0 rounded-md bg-lilac/10 px-2 py-0.5 text-sm font-medium text-lilac tabular-nums ring-1 ring-lilac/20">
      {amount}
    </span>
  );
}
