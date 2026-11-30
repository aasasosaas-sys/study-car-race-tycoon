"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Text first, pictures after: the image request starts only once the element is on screen and the
 * browser is idle, so switching shop tabs never waits on dozens of images. Fades in when loaded.
 */
export default function LazyImg({ src, alt = "", className = "" }: { src: string; alt?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [go, setGo] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let idle = 0;
    const start = () => {
      const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
      if (w.requestIdleCallback) idle = w.requestIdleCallback(() => setGo(true), { timeout: 400 });
      else idle = window.setTimeout(() => setGo(true), 60);
    };
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          start();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      const w = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      clearTimeout(idle);
    };
  }, [src]);
  return (
    <div ref={ref} className={`relative overflow-hidden bg-white/5 ${className}`}>
      {go && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} decoding="async" onLoad={() => setLoaded(true)} className={`h-full w-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`} />
      )}
    </div>
  );
}
