import { useEffect, useState } from "react";

export function useChartWidth() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    if (!element) return;
    const measure = () =>
      setWidth(Math.max(100, Math.floor(element.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width] as const;
}

export function chartScale(maximum: number) {
  const step = Math.max(1, Math.ceil(maximum / 4));
  const limit = Math.max(step, Math.ceil(maximum / step) * step);
  const ticks = Array.from(
    { length: limit / step + 1 },
    (_, index) => index * step,
  );
  return { limit, ticks };
}
