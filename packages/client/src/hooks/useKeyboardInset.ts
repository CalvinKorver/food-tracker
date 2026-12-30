import { useEffect, useState } from "react";

/**
 * Height in px of the on-screen keyboard overlapping the bottom of the page.
 *
 * The iOS app only shrinks <body>, which `fixed`/`dvh` sheets ignore, so read
 * the height from the window events Capacitor's Keyboard plugin fires. Mobile
 * browsers report it by shrinking the visual viewport instead.
 */
export function useKeyboardInset(): number {
  const [nativeInset, setNativeInset] = useState(0);
  const [viewportInset, setViewportInset] = useState(0);

  useEffect(() => {
    const onShow = (event: Event) => {
      const { keyboardHeight } = event as Event & { keyboardHeight?: number };
      setNativeInset(keyboardHeight ?? 0);
    };
    const onHide = () => setNativeInset(0);
    window.addEventListener("keyboardWillShow", onShow);
    window.addEventListener("keyboardWillHide", onHide);

    const viewport = window.visualViewport;
    const onViewport = () => {
      // Pinch zoom also shrinks the visual viewport; that is not a keyboard.
      if (!viewport || viewport.scale > 1.01) return setViewportInset(0);
      setViewportInset(
        Math.max(
          0,
          Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
        ),
      );
    };
    viewport?.addEventListener("resize", onViewport);
    viewport?.addEventListener("scroll", onViewport);

    return () => {
      window.removeEventListener("keyboardWillShow", onShow);
      window.removeEventListener("keyboardWillHide", onHide);
      viewport?.removeEventListener("resize", onViewport);
      viewport?.removeEventListener("scroll", onViewport);
    };
  }, []);

  return Math.max(nativeInset, viewportInset);
}
