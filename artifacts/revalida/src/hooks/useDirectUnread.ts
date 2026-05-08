import { useCallback, useEffect, useState } from "react";

/**
 * Lightweight hook that tracks unread direct-message counts per partner.
 * Storage: localStorage key `directUnread:<userId>` → JSON object { [partnerId]: count }
 * Reactivity: cross-component via a custom DOM event so siblings stay in sync.
 */

const PREFIX = "directUnread:";
const EVENT = "direct-unread-change";

function key(userId: string) {
  return `${PREFIX}${userId}`;
}

function readMap(userId: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(key(userId)) ?? "{}");
  } catch {
    return {};
  }
}

function writeMap(userId: string, map: Record<string, number>) {
  localStorage.setItem(key(userId), JSON.stringify(map));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { userId } }));
}

export function useDirectUnread(currentUserId: string | null) {
  const [unread, setUnread] = useState<Record<string, number>>(() =>
    currentUserId ? readMap(currentUserId) : {},
  );

  // Sync when another hook instance writes to localStorage
  useEffect(() => {
    if (!currentUserId) return;
    const handler = (e: Event) => {
      const evt = e as CustomEvent<{ userId: string }>;
      if (evt.detail.userId === currentUserId) {
        setUnread(readMap(currentUserId));
      }
    };
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, [currentUserId]);

  /** Increment unread count for a specific partner */
  const increment = useCallback(
    (partnerId: string) => {
      if (!currentUserId) return;
      setUnread((prev) => {
        const next = { ...prev, [partnerId]: (prev[partnerId] ?? 0) + 1 };
        writeMap(currentUserId, next);
        return next;
      });
    },
    [currentUserId],
  );

  /** Zero out unread count for a specific partner (call when opening that chat) */
  const markRead = useCallback(
    (partnerId: string) => {
      if (!currentUserId) return;
      setUnread((prev) => {
        if (!prev[partnerId]) return prev;
        const next = { ...prev, [partnerId]: 0 };
        writeMap(currentUserId, next);
        return next;
      });
    },
    [currentUserId],
  );

  const totalUnread = Object.values(unread).reduce((s, v) => s + v, 0);

  return { unread, totalUnread, markRead, increment };
}
