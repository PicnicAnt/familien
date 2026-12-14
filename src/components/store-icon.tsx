/* eslint-disable @next/next/no-img-element -- tiny local icons; next/image adds nothing here */

/**
 * The store's own round icon (public/stores): its website favicon centred in a disc with a
 * ring in the store's colour, made from the favicons with sharp. Decorative: the store's name is always written beside it.
 *
 * In a pill tag, pass the tag's height and `className` with negative margins equal to its
 * padding: the icon then fills the tag's round end without making the tag taller.
 */
export function StoreIcon({
  storeId,
  size = 16,
  className = "rounded-full",
}: {
  storeId: string;
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={`/stores/${storeId}.png`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className={`shrink-0 object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
