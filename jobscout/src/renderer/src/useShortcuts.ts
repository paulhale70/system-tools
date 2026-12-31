import { useEffect } from 'react';
import { useStore } from './store';

export const KEYWORD_INPUT = 'filter-keywords';

/** `/` j k s a n, unless the user is typing, holding a modifier, or has turned them off. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (!s.settings?.shortcuts || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const target = e.target as HTMLElement;
      if (target.closest('input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]'))
        return;
      const inDialog = document.querySelector('dialog[open]') !== null;

      if (e.key === '/' && !inDialog) {
        if (s.view !== 'search') s.setView('search');
        // The search screen may only appear after this event.
        requestAnimationFrame(() => document.getElementById(KEYWORD_INPUT)?.focus());
      } else if ((e.key === 'j' || e.key === 'k') && s.view === 'search' && !inDialog)
        s.step(e.key === 'j' ? 1 : -1);
      else if (s.selectedId === null) return;
      else if (e.key === 's') void s.advance('saved');
      else if (e.key === 'a') void s.advance('applied');
      else if (e.key === 'n') s.requestNote();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
