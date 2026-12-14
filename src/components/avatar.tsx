/**
 * A family member's initial in a circle. The stored colours are strong; on the dark
 * theme they are shown as a light pastel with dark text.
 */
export function Avatar({ name, color, size = "md" }: { name: string; color: string; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "size-5 text-[10px]", md: "size-7 text-sm", lg: "size-9 text-base" };
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full font-bold text-night ${sizes[size]}`}
      style={{ background: `color-mix(in oklab, ${color} 55%, #fff)` }}
    >
      {name[0]}
    </span>
  );
}
