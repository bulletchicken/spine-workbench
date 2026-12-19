import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import './StageCaption.css';

/** The caption follows the real dock height, including an open review card. */
export function StageCaption({ children, className = '' }: { children: ReactNode; className?: string }) {
  const caption = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const part = caption.current, surface = part?.parentElement;
    const frame = part?.closest<HTMLElement>('.frame, .place-gallery'), dock = frame?.querySelector('.dock');
    if (part == null || surface == null || frame == null || dock == null) return;
    const place = () => {
      const gap = parseFloat(getComputedStyle(part).getPropertyValue('--space-12'));
      const controls = dock.getBoundingClientRect(), stage = surface.getBoundingClientRect();
      const beside = controls.left >= stage.right;
      frame.style.setProperty('--stage-caption-room', `${String(part.offsetHeight + gap)}px`);
      part.style.top = beside ? 'calc(100% + var(--space-6))' : `${String(controls.top - stage.top - gap - part.offsetHeight)}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(dock); observer.observe(surface); observer.observe(part);
    window.addEventListener('resize', place);
    return () => { observer.disconnect(); window.removeEventListener('resize', place); frame.style.removeProperty('--stage-caption-room'); };
  }, []);
  return <p ref={caption} className={`stage-caption ${className}`}>{children}</p>;
}
