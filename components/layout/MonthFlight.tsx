'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

interface Trace {
  box: DOMRect;
  month: string;
  target: string;
  time: number;
}

/** 只捕捉站内月份柱的几何信息；不复制资料内容，不拦截点击，不改变历史。 */
export function MonthFlight() {
  const source = useRef<Trace | null>(null);
  const path = usePathname();
  useEffect(() => {
    const capture = (event: MouseEvent) => {
      source.current = null;
      if (event.metaKey || event.shiftKey || event.ctrlKey || event.button !== 0) return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>('.profile-months a.range-open')
          : null;
      if (!link || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const bar = link.parentElement?.querySelector('div');
      const month = new URL(link.href).searchParams.get('month');
      if (!bar || !month) return;
      source.current = { box: bar.getBoundingClientRect(), target: link.pathname, month, time: performance.now() };
    };
    document.addEventListener('click', capture, true);
    return () => document.removeEventListener('click', capture, true);
  }, []);
  useEffect(() => {
    const trace = source.current;
    if (!trace || trace.target !== path || performance.now() - trace.time > 2800) return;
    source.current = null;
    let flight: HTMLDivElement | undefined;
    let anim: Animation | undefined;
    let frame = 0;
    const start = performance.now();
    const findTarget = () => {
      const btn = document.querySelector<HTMLElement>('[data-testid="month-' + trace.month + '"][aria-pressed="true"]');
      const end = btn?.getBoundingClientRect();
      if (!end?.width) {
        if (performance.now() - start < 720) frame = requestAnimationFrame(findTarget);
        return;
      }
      const box = trace.box;
      if (end.bottom < 50 || end.top > innerHeight || box.top > innerHeight || !Element.prototype.animate) return;
      flight = document.createElement('div');
      flight.className = 'travelling-month';
      flight.setAttribute('aria-hidden', 'true');
      const width = Math.min(box.width, 52);
      Object.assign(flight.style, {
        width: width + 'px',
        height: box.height + 'px',
        top: box.y + 'px',
        left: box.x + (box.width - width) / 2 + 'px',
      });
      document.body.appendChild(flight);
      const x = end.x + end.width / 2 - box.x - box.width / 2;
      const y = end.y + end.height / 2 - box.y - box.height / 2;
      const finish =
        'translate(' + x + 'px,' + y + 'px) scale(' + end.width / width + ',' + end.height / box.height + ')';
      anim = flight.animate(
        [
          { transform: 'none', opacity: 0.7, backgroundColor: '#28594b' },
          {
            transform: 'translate(' + x * 0.48 + 'px,' + (y * 0.48 - 14) + 'px) scale(.22,.52)',
            offset: 0.4,
            opacity: 0.9,
          },
          { transform: finish, offset: 0.88, opacity: 0.5, backgroundColor: '#ac4529' },
          { transform: finish, opacity: 0, backgroundColor: '#ac4529' },
        ],
        { duration: 465, easing: 'cubic-bezier(.25,.66,.24,1)' },
      );
      anim.onfinish = () => flight?.remove();
    };
    frame = requestAnimationFrame(findTarget);
    return () => {
      cancelAnimationFrame(frame);
      anim?.cancel();
      flight?.remove();
    };
  }, [path]);
  return null;
}
