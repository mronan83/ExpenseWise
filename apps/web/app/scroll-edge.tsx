'use client';

import { useEffect } from 'react';

/**
 * Marks the page as scrolled once anything has gone under a screen's header, so the header
 * shows its edge only then (#119): a hairline where there is something to divide, and none at
 * the top of a screen.
 */
export function ScrollEdge() {
  useEffect(() => {
    let frame = 0;
    const mark = () => {
      frame = 0;
      document.documentElement.toggleAttribute('data-scrolled', window.scrollY > 0);
    };
    const scrolled = () => {
      if (!frame) frame = requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      window.removeEventListener('scroll', scrolled);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
