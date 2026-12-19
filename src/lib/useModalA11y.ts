import { useEffect, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let openModalCount = 0;
let savedBodyOverflow = '';
let savedHtmlOverscroll = '';

function lockBodyScroll(): void {
  if (typeof document === 'undefined') return;
  if (openModalCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'contain';
  }
  openModalCount += 1;
}

function unlockBodyScroll(): void {
  if (typeof document === 'undefined') return;
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
    document.documentElement.style.overscrollBehavior = savedHtmlOverscroll;
  }
}

function markSiblingsInert(dialogEl: HTMLElement | null): () => void {
  if (!dialogEl || typeof document === 'undefined') return () => undefined;
  const touched: Array<{ el: HTMLElement; prevInert: boolean }> = [];
  let current: HTMLElement | null = dialogEl;

  while (current && current !== document.body) {
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      if (child === current || !(child instanceof HTMLElement)) continue;
      if (child.id === 'vinylx-turnstile-slot') continue;
      if (!child.inert) {
        touched.push({ el: child, prevInert: child.inert });
        child.inert = true;
      }
    }
    if (parent.id === 'root' || parent === document.body) break;
    current = parent;
  }

  return () => {
    for (const item of touched) {
      item.el.inert = item.prevInert;
    }
  };
}

export function useModalA11y(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    lockBodyScroll();

    const container = containerRef.current;
    const dialogRoot = (container?.closest('[role="dialog"]') as HTMLElement | null) ?? container;
    const restoreInert = markSiblingsInert(dialogRoot);

    const focusTimer = window.setTimeout(() => {
      const target = containerRef.current;
      if (!target) return;
      const autoTarget = target.querySelector<HTMLElement>('[data-autofocus]');
      if (autoTarget) {
        autoTarget.focus();
        return;
      }
      const focusables = target.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      focusables[0]?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const activeContainer = containerRef.current;
      if (!activeContainer) return;
      const focusables = Array.from(
        activeContainer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      restoreInert();
      unlockBodyScroll();
      previouslyFocused?.focus?.();
    };
  }, [open, containerRef, onClose]);
}
