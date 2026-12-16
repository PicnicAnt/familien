"use client";

import { useState, useTransition } from "react";
import type { ReservationDto } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { getReservations } from "../actions";

/**
 * "Vis reservationer" on a wish list. Hidden by default and kept in this component's state
 * only (not stored anywhere), so a child picking up the phone later doesn't see them. The
 * names are fetched from the server only when shown.
 */
export function useReservations(listId: string) {
  const [reservations, setReservations] = useState<Map<string, ReservationDto> | null>(null);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();

  function toggle() {
    setFailed(false);
    if (reservations) {
      setReservations(null);
      return;
    }
    startTransition(async () => {
      try {
        const rows = await getReservations(listId);
        setReservations(new Map(rows.map((row) => [row.itemId, row])));
      } catch {
        setFailed(true);
      }
    });
  }

  // Sits in the wish list's row of buttons; its messages go on their own line below it.
  const toggleButton = (
    <>
      {reservations?.size === 0 && (
        <p className="order-last w-full text-right text-sm text-stone-500">{strings.lists.noReservations}</p>
      )}
      {failed && (
        <p role="alert" className="order-last w-full text-right text-sm text-amber-900">
          {strings.lists.reservationsFailed}
        </p>
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={isPending}
        aria-pressed={reservations !== null}
        className="sky-chip flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-60"
      >
        {/* An open eye while they show, struck through while hidden. */}
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10Z" />
          <circle cx="10" cy="10" r="2.5" />
          {!reservations && <path d="M3.5 3.5l13 13" />}
        </svg>
        {strings.lists.reservations}
      </button>
    </>
  );

  return { reservationOf: (itemId: string) => reservations?.get(itemId), toggleButton };
}

/** The tag under a reserved wish, while reservations are shown. */
export function ReservationTag({ reservation }: { reservation: ReservationDto }) {
  return (
    <p className="-mt-1 pb-2 text-xs font-medium text-lilac">
      {strings.lists.reservedBy(reservation.name, reservation.when)}
    </p>
  );
}
