/** A clock for the programme, a clipboard for a task. */
export function TypeIcon({ programme, className = "size-4.5" }: { programme: boolean; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} shrink-0 fill-none stroke-current stroke-[1.6] ${programme ? "text-mint" : "text-lilac"}`}
    >
      {programme ? (
        <path d="M10 2.8a7.2 7.2 0 100 14.4 7.2 7.2 0 000-14.4zM10 6v4l2.6 1.8" />
      ) : (
        <path d="M7.5 3.8H5.2v13.4h9.6V3.8h-2.3M7.5 2.6h5v2.6h-5zM7.6 11l1.7 1.7 3.2-3.4" />
      )}
    </svg>
  );
}
