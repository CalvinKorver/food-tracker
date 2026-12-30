import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

const PARK_DELETE_X = -72;
const PARK_EDIT_X = 72;
const OPEN_EVENT = "swipe-to-delete-open";

type SwipeToDeleteRowProps = {
  children: ReactNode;
  onDelete: () => Promise<unknown>;
  onEdit?: () => void;
  disabled?: boolean;
  /** Inside a shared card: the card draws the frame, not the row. */
  grouped?: boolean;
};

/**
 * Pointer-based swipe actions (no Motion). Motion's drag attrs were
 * rewritten by Safari before hydrate and caused attribute mismatches.
 * Left swipe = delete; optional right swipe = edit.
 */
export function SwipeToDeleteRow({
  children,
  onDelete,
  onEdit,
  disabled = false,
  grouped = false,
}: SwipeToDeleteRowProps) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const foregroundRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const xRef = useRef(0);
  const widthRef = useRef(300);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const draggingRef = useRef(false);
  const lockedRef = useRef<"x" | "y" | null>(null);
  const deletingRef = useRef(false);
  const [parked, setParked] = useState<"delete" | "edit" | null>(null);
  const [pending, startTransition] = useTransition();
  const canEdit = Boolean(onEdit);

  const setX = useCallback((next: number, animate: boolean) => {
    xRef.current = next;
    const el = foregroundRef.current;
    if (!el) return;
    el.style.transition = animate
      ? "transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)"
      : "none";
    // At rest drop the layer: a composited row at x=0 lets the action strips bleed at its edge.
    el.style.transform = next === 0 ? "" : `translate3d(${next}px,0,0)`;
    // Hide the strips at rest too, or their color shows along rounded corners.
    const actions = actionsRef.current;
    if (!actions) return;
    actions.style.transition =
      next === 0 && animate ? "visibility 0s 180ms" : "none";
    actions.style.visibility = next === 0 ? "" : "visible";
  }, []);

  const snapTo = useCallback(
    (target: number) => {
      setX(target, true);
      if (target === PARK_DELETE_X) setParked("delete");
      else if (target === PARK_EDIT_X) setParked("edit");
      else setParked(null);
    },
    [setX],
  );

  const close = useCallback(() => {
    snapTo(0);
  }, [snapTo]);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === id) return;
      if (xRef.current === 0 && !parked) return;
      snapTo(0);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [id, parked, snapTo]);

  useEffect(() => {
    if (!parked) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && containerRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [parked, close]);

  const commitDelete = useCallback(() => {
    if (disabled || deletingRef.current || pending) return;
    deletingRef.current = true;
    setX(-(widthRef.current || containerRef.current?.offsetWidth || 300), true);
    startTransition(async () => {
      try {
        await onDelete();
      } catch {
        deletingRef.current = false;
        snapTo(0);
      }
    });
  }, [disabled, onDelete, pending, setX, snapTo]);

  const commitEdit = useCallback(() => {
    if (disabled || !onEdit) return;
    snapTo(0);
    onEdit();
  }, [disabled, onEdit, snapTo]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || pending || deletingRef.current) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    draggingRef.current = true;
    lockedRef.current = null;
    widthRef.current = containerRef.current?.offsetWidth ?? 300;
    startXRef.current = event.clientX;
    startYRef.current = event.clientY;
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: id }));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = event.clientX - startXRef.current;
    const dy = event.clientY - startYRef.current;

    if (!lockedRef.current) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      lockedRef.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (lockedRef.current === "y") {
        draggingRef.current = false;
        return;
      }
      // Capture only once it's a swipe; capturing on pointerdown retargets
      // the click, so taps on links/buttons inside the row would do nothing.
      foregroundRef.current?.setPointerCapture(event.pointerId);
    }
    if (lockedRef.current !== "x") return;

    event.preventDefault();
    const minX = -widthRef.current;
    const maxX = canEdit ? PARK_EDIT_X : 0;
    const next = Math.min(maxX, Math.max(minX, dx));
    setX(next, false);
  };

  const onPointerUp = () => {
    if (!draggingRef.current && lockedRef.current !== "x") {
      lockedRef.current = null;
      return;
    }
    draggingRef.current = false;
    lockedRef.current = null;

    if (disabled || deletingRef.current) return;

    const width = widthRef.current;
    const current = xRef.current;

    if (current <= -width * 0.55) {
      commitDelete();
      return;
    }
    if (current < 0) {
      snapTo(current <= PARK_DELETE_X * 0.45 ? PARK_DELETE_X : 0);
      return;
    }
    if (canEdit && current > 0) {
      snapTo(current >= PARK_EDIT_X * 0.45 ? PARK_EDIT_X : 0);
      return;
    }
    snapTo(0);
  };

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden ${
        grouped ? "" : "rounded-row border border-border"
      }`}
    >
      <div ref={actionsRef} className="invisible absolute inset-0">
        <div
          className="absolute inset-0 flex items-center justify-end bg-danger px-5"
          aria-hidden="true"
        >
          <button
            type="button"
            tabIndex={parked === "delete" ? 0 : -1}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white"
            aria-label="Delete"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              commitDelete();
            }}
          >
            <TrashIcon />
          </button>
        </div>

        {canEdit ? (
          <div
            className="absolute inset-y-0 left-0 flex w-[72px] items-center justify-center bg-accent"
            aria-hidden="true"
          >
            <button
              type="button"
              tabIndex={parked === "edit" ? 0 : -1}
              className="flex h-11 w-11 items-center justify-center rounded-full text-on-accent"
              aria-label="Edit"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                commitEdit();
              }}
            >
              <EditIcon />
            </button>
          </div>
        ) : null}
      </div>

      <div
        ref={foregroundRef}
        className="relative z-[1] bg-surface touch-pan-y"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        // A native link/image drag would steal the swipe.
        onDragStart={(e) => e.preventDefault()}
      >
        {children}
      </div>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
