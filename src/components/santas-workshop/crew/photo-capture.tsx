"use client";

import { useId, useRef } from "react";
import { CREW_BTN, CREW_BTN_OUTLINE } from "./crew-styles";

interface Props {
  /** The stuffy's name, used in the inputs' accessible names so the right photo goes on the right stuffy. */
  stuffyLabel: string;
  /** One line telling the worker what to include or leave out of the shot. */
  prompt: string;
  /** "Take photo" label for the camera button. */
  takeLabel?: string;
  busy?: boolean;
  /** A photo was taken or chosen. The parent downscales and queues it at once. */
  onUse(file: File): void;
  disabled?: boolean;
  /** When set, both capture buttons are disabled and this sentence says why. */
  disabledReason?: string;
  /** A small pill above the buttons (e.g. the group photo's scene), so the worker sees where the photo goes before taking it. */
  pill?: string;
}

const REMINDER = "Stuffies only, never the children.";
const SAVING = "Saving the photo on this phone…";

/**
 * Camera capture through a file input with `capture`: it opens the phone's own camera
 * app, so it works without any camera permission prompt and on every browser. A second
 * input without `capture` lets the volunteer choose a photo already on the phone.
 *
 * The photo is handed to the parent the moment the camera returns it: there is no
 * preview and no confirm button. That button was a step a volunteer could miss
 * (2026: two group photos were taken, never sent, and existed nowhere else). A bad shot
 * is fixed by taking another; group photos are reviewed by an admin before anything
 * is public, and a portrait retake replaces the current one.
 */
export function PhotoCapture({ stuffyLabel, prompt, takeLabel = "Take photo", busy = false, onUse, disabled: disabledProp = false, disabledReason, pill }: Props) {
  const disabled = disabledProp || !!disabledReason;
  const inputId = useId();
  const libraryId = useId();
  const input = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);

  function picked(file: File | undefined) {
    // Clear both inputs so the same file (or a second shot) fires `change` again.
    if (input.current) input.current.value = "";
    if (library.current) library.current.value = "";
    if (file) onUse(file);
  }

  return (
    <div className="space-y-3">
      <p className="text-base text-gray-800">{prompt}</p>
      <p className="text-sm font-medium text-gray-600">{REMINDER}</p>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label={`${takeLabel} of ${stuffyLabel}`}
        onChange={(e) => picked(e.target.files?.[0])}
        disabled={disabled || busy}
      />
      <input
        ref={library}
        id={libraryId}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label={`Choose a saved photo of ${stuffyLabel}`}
        onChange={(e) => picked(e.target.files?.[0])}
        disabled={disabled || busy}
      />
      <div className="space-y-3">
        {pill && <p className="inline-block rounded-lg bg-lions-gold/20 px-3 py-1 text-sm font-semibold text-gray-900">{pill}</p>}
        {disabledReason && (
          <p role="status" className="font-semibold text-amber-900">
            {disabledReason}
          </p>
        )}
        {busy && (
          <p role="status" className="font-semibold text-gray-900">
            {SAVING}
          </p>
        )}
        <label htmlFor={inputId} className={`${CREW_BTN} cursor-pointer ${disabled || busy ? "pointer-events-none opacity-60" : ""}`}>
          {takeLabel}
        </label>
        <label htmlFor={libraryId} className={`${CREW_BTN_OUTLINE} cursor-pointer ${disabled || busy ? "pointer-events-none opacity-60" : ""}`}>
          Choose a saved photo
        </label>
      </div>
    </div>
  );
}
