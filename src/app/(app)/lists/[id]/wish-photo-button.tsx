"use client";

import { useRef, useState } from "react";
import { cancelAiWork } from "@/lib/ai-cancel";
import { MAX_PHOTO_BASE64, newId, type ListItemDto } from "@/lib/list-types";
import { strings } from "@/lib/strings";
import { addPlanFromPhoto, addWishesFromPhoto } from "../wish-photo-actions";

const TEXTS = {
  wishlist: { added: strings.lists.photoAdded, none: strings.lists.photoNone },
  inventory: { added: strings.lists.inventoryPhotoAdded, none: strings.lists.inventoryPhotoNone },
  plan: { added: strings.plan.photoAdded, none: strings.plan.photoNone },
};

/**
 * "Scan": takes a photo of a wish list, a plan on paper or the fridge (the camera on a phone, a
 * file elsewhere), and Claude reads what is on it and adds it. The photo is scaled down here first. While Claude
 * reads, a tap on the button stops it.
 */
export function WishPhotoButton({
  listId,
  type,
  onAdded,
}: {
  listId: string;
  /** What the photo is of: a wish list, the fridge or a cupboard (inventory), or a plan. */
  type: keyof typeof TEXTS;
  onAdded: (items: ListItemDto[]) => void;
}) {
  const texts = TEXTS[type];
  const inputRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);

  function stop() {
    if (tokenRef.current) cancelAiWork(tokenRef.current);
    tokenRef.current = null;
    setIsReading(false);
  }

  async function read(file: File) {
    const token = newId();
    tokenRef.current = token;
    setIsReading(true);
    setMessage(null);
    try {
      const photo = await toJpegBase64(file);
      const result = await (type === "plan" ? addPlanFromPhoto : addWishesFromPhoto)(listId, photo, token);
      if (tokenRef.current !== token) return;
      if (result.ok) {
        onAdded(result.items);
        setMessage({
          text: texts.added(result.added),
          isError: false,
        });
      } else if (result.reason !== "stopped") {
        setMessage({
          text:
            result.reason === "none"
              ? texts.none
              : strings.lists.photoError,
          isError: true,
        });
      }
    } catch {
      if (tokenRef.current === token)
        setMessage({ text: strings.lists.photoError, isError: true });
    } finally {
      if (tokenRef.current === token) {
        tokenRef.current = null;
        setIsReading(false);
      }
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // The same photo can be chosen again.
          event.currentTarget.value = "";
          if (file) void read(file);
        }}
      />
      <button
        type="button"
        onClick={isReading ? stop : () => inputRef.current?.click()}
        aria-busy={isReading}
        aria-label={
          isReading
            ? `${strings.lists.photoReading} ${strings.ai.stopHint}`
            : undefined
        }
        className={`sky-chip relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
          isReading ? "ai-busy" : ""
        }`}
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="ai-icon size-4 fill-none stroke-current stroke-2"
        >
          <path d="M3 7a2 2 0 0 1 2-2h1.5l1.5-2h4l1.5 2H15a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <circle cx="10" cy="10.5" r="3" />
        </svg>
        {isReading ? strings.lists.photoReading : strings.lists.takePhoto}
      </button>
      {message && (
        <p
          role={message.isError ? "alert" : "status"}
          className={`order-last w-full text-right text-sm ${message.isError ? "text-amber-900" : "text-stone-600"}`}
        >
          {message.text}
        </p>
      )}
    </>
  );
}

/** The photo as a JPEG of at most 1600 px (smaller if needed), base64 without the data: prefix. */
async function toJpegBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    for (const [maxSide, quality] of [
      [1600, 0.82],
      [1280, 0.75],
      [1024, 0.7],
    ]) {
      const scale = Math.min(
        1,
        maxSide / Math.max(bitmap.width, bitmap.height),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas");
      // White behind transparent images (screenshots), since JPEG has no transparency.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      if (base64.length <= MAX_PHOTO_BASE64) return base64;
    }
    throw new Error("Photo too large");
  } finally {
    bitmap.close();
  }
}
