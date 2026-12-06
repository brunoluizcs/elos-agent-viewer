import { useCallback, useLayoutEffect, useRef, useState } from "react";

export type ScrollMetrics = {
  scrollWidth: number;
  clientWidth: number;
  scrollLeft: number;
};

export type FollowScroll = {
  readonly following: boolean;
  readonly viewportRef: (node: HTMLElement | null) => void;
  onManualScroll: () => void;
  syncToEnd: (element?: ScrollMetrics | null) => void;
};

/**
 * Follows the horizontal end of the swimlane until the user scrolls away.
 * Changing `fixtureKey` turns follow back on during render, before paint.
 */
export function useFollowScroll(
  fixtureKey: string | null,
  extentPx: number,
): FollowScroll {
  const elementRef = useRef<HTMLElement | null>(null);
  const unlistenRef = useRef<(() => void) | null>(null);
  const followingRef = useRef(true);
  const suppressRef = useRef(false);
  const lastProgrammaticRef = useRef<number | null>(null);
  const [following, setFollowing] = useState(true);
  const [trackedFixture, setTrackedFixture] = useState(fixtureKey);

  if (trackedFixture !== fixtureKey) {
    setTrackedFixture(fixtureKey);
    setFollowing(true);
    followingRef.current = true;
  } else {
    followingRef.current = following;
  }

  const onManualScroll = useCallback(() => {
    if (!followingRef.current) {
      return;
    }
    followingRef.current = false;
    setFollowing(false);
  }, []);

  const syncToEnd = useCallback((element?: ScrollMetrics | null) => {
    if (!followingRef.current) {
      return;
    }

    const target = element === undefined ? elementRef.current : element;
    if (target === null || target === undefined) {
      return;
    }

    const next = Math.max(0, target.scrollWidth - target.clientWidth);
    lastProgrammaticRef.current = next;
    if (target.scrollLeft === next) {
      return;
    }

    suppressRef.current = true;
    target.scrollLeft = next;
    queueMicrotask(() => {
      suppressRef.current = false;
    });
  }, []);

  const bindScroller = useCallback(
    (element: HTMLElement | null) => {
      if (elementRef.current === element) {
        return;
      }

      unlistenRef.current?.();
      unlistenRef.current = null;
      elementRef.current = element;
      if (element === null) {
        return;
      }

      const handleScroll = () => {
        if (suppressRef.current || lastProgrammaticRef.current === null) {
          return;
        }
        if (element.scrollLeft === lastProgrammaticRef.current) {
          return;
        }
        onManualScroll();
      };

      element.addEventListener("scroll", handleScroll);
      unlistenRef.current = () => {
        element.removeEventListener("scroll", handleScroll);
      };
    },
    [onManualScroll],
  );

  const viewportRef = useCallback(
    (node: HTMLElement | null) => {
      bindScroller(resolveScroller(node));
      syncToEnd();
    },
    [bindScroller, syncToEnd],
  );

  useLayoutEffect(() => {
    syncToEnd();
  }, [extentPx, fixtureKey, syncToEnd]);

  return { following, viewportRef, onManualScroll, syncToEnd };
}

function resolveScroller(node: HTMLElement | null): HTMLElement | null {
  if (node === null) {
    return null;
  }
  if (node.classList.contains("swimlane")) {
    return node;
  }
  const nested = node.querySelector(".swimlane");
  return nested instanceof HTMLElement ? nested : null;
}
