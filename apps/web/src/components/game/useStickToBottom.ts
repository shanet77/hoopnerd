import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const PINNED_THRESHOLD_PX = 48;

export function useStickToBottom<T extends HTMLElement>(trigger: unknown) {
  const ref = useRef<T>(null);
  const pinned = useRef(true);

  const scrollToBottomIfPinned = useCallback(() => {
    const el = ref.current;
    if (!el || !pinned.current) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    pinned.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < PINNED_THRESHOLD_PX;
  }, []);

  useLayoutEffect(scrollToBottomIfPinned, [trigger, scrollToBottomIfPinned]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(scrollToBottomIfPinned);
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollToBottomIfPinned]);

  return { ref, onScroll };
}
