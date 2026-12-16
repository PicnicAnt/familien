"use client";

import { useState } from "react";
import type { ListItemDto, ReservationDto } from "@/lib/list-types";
import { strings } from "@/lib/strings";

/**
 * "Reservationer" on a wish list. The reservations come with the list's items; this only shows
 * or hides them. Hidden by default and kept in this component's state only (not stored
 * anywhere), so a child picking up the phone later doesn't see them.
 */
export function useReservations(items: ListItemDto[]) {
  const [shown, setShown] = useState(false);
  const toggle = () => setShown((value) => !value);
  const noneReserved = !items.some((item) => item.reservation);

  // Sits in the wish list's row of buttons; its messages go on their own line below it.
  const toggleButton = (
    <>
      {shown && noneReserved && (
        <p className="order-last w-full text-right text-sm text-stone-800">{strings.lists.noReservations}</p>
      )}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={shown}
        className="sky-chip flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-60"
      >
        {/* An open eye while they show, struck through while hidden. */}
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10Z" />
          <circle cx="10" cy="10" r="2.5" />
          {!shown && <path d="M3.5 3.5l13 13" />}
        </svg>
        {strings.lists.reservations}
      </button>
    </>
  );

  return {
    reservationOf: (item: ListItemDto) => (shown ? (item.reservation ?? undefined) : undefined),
    toggleButton,
  };
}

/** The tag under a reserved wish, while reservations are shown. */
export function ReservationTag({ reservation }: { reservation: ReservationDto }) {
  return (
    <p className="-mt-1 pb-2 text-xs font-medium text-lilac">
      {strings.lists.reservedBy(reservation.name, reservation.when)}
    </p>
  );
}
