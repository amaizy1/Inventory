import { useEffect, useRef, useState } from 'react';

interface UseInfiniteSliceOptions {
  total: number;
  initialCount?: number;
  step?: number;
  resetKey?: string;
}

/**
 * Progressively reveals items as the user scrolls near the bottom (like an e-commerce store),
 * keeping DOM size and memory usage small even with hundreds or thousands of designs.
 */
export function useInfiniteSlice({
  total,
  initialCount = 20,
  step = 20,
  resetKey = '',
}: UseInfiniteSliceOptions) {
  const [visibleCount, setVisibleCount] = useState(initialCount);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(initialCount);
  }, [resetKey, initialCount]);

  const hasMore = visibleCount < total;

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(total, prev + step));
        }
      },
      { rootMargin: '400px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, total, step, visibleCount]);

  const loadMore = () => {
    setVisibleCount((prev) => Math.min(total, prev + step));
  };

  return {
    visibleCount,
    hasMore,
    sentinelRef,
    loadMore,
    remaining: Math.max(0, total - visibleCount),
  };
}
