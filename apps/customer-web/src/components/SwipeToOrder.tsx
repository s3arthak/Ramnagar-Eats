import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronRight } from "lucide-react";

const HANDLE_SIZE = 50;
const TRACK_PADDING = 5;
const COMPLETE_AT = 0.82;

/**
 * Swipe-style "slide to order" control, like the Swiggy app.
 * Drag the handle to the right edge to confirm. Also works with Enter/Space.
 */
export function SwipeToOrder({
  label,
  disabled = false,
  loading = false,
  onConfirm,
}: {
  label: string;
  disabled?: boolean;
  loading?: boolean;
  onConfirm: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [max, setMax] = useState(0);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [completed, setCompleted] = useState(false);
  const startX = useRef(0);
  const startOffset = useRef(0);
  const offsetRef = useRef(0);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.max(0, el.clientWidth - HANDLE_SIZE - TRACK_PADDING * 2);
      setMax(next);
      if (completed) {
        setOffset(next);
        offsetRef.current = next;
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [completed]);

  // If placing failed, slide back so the user can try again.
  useEffect(() => {
    if (!loading && completed) {
      setCompleted(false);
      setOffset(0);
      offsetRef.current = 0;
    }
  }, [loading, completed]);

  const locked = disabled || loading || completed;

  function setPosition(value: number) {
    offsetRef.current = value;
    setOffset(value);
  }

  function beginDrag(event: PointerEvent<HTMLButtonElement>) {
    if (locked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startX.current = event.clientX;
    startOffset.current = offsetRef.current;
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!dragging) return;
    setPosition(Math.min(max, Math.max(0, startOffset.current + event.clientX - startX.current)));
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!dragging) return;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* pointer capture already released */
    }
    if (max > 0 && offsetRef.current >= max * COMPLETE_AT) {
      setCompleted(true);
      setPosition(max);
      onConfirm();
    } else {
      setPosition(0);
    }
  }

  function complete() {
    if (locked) return;
    setCompleted(true);
    setPosition(max);
    onConfirm();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      complete();
    }
  }

  const progress = max > 0 ? offset / max : 0;

  return (
    <div
      ref={trackRef}
      className={`swipe-order${dragging ? " is-dragging" : ""}${completed ? " is-complete" : ""}${disabled ? " is-disabled" : ""}`}
      style={{ ["--swipe-x" as string]: `${offset}px`, ["--swipe-progress" as string]: `${progress}` }}
      role="group"
      aria-label="Slide to place order"
    >
      <span className="swipe-order__fill" aria-hidden="true" />
      <span className={`swipe-order__label${progress > 0.55 ? " is-hidden" : ""}`} aria-hidden="true">
        {loading ? "Placing order…" : label}
      </span>
      <button
        type="button"
        className="swipe-order__handle"
        disabled={disabled || loading}
        aria-label={loading ? "Placing order" : "Slide to place order"}
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        {loading ? (
          <span className="swipe-order__spinner" aria-hidden="true" />
        ) : (
          <ChevronRight size={22} strokeWidth={3} />
        )}
      </button>
    </div>
  );
}
