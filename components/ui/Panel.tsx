'use client';
import React from 'react';

interface PanelProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  side?: 'left' | 'right';
  closeLabel?: string;
}

export function Panel({ open, onClose, title, children, side = 'right', closeLabel = 'Close' }: PanelProps) {
  if (!open) return null;
  
  const position = side === 'left' ? 'left-0' : 'right-0';
  
  return (
    <>
      <div
        className="fixed inset-0 bg-ink/20 z-40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`fixed ${position} top-16 bottom-0 w-full sm:w-96 bg-paper paper-card shadow-2xl z-50 overflow-y-auto scrollbar-thin`}
        role="dialog"
        aria-label={title}
      >
        <div className="sticky top-0 bg-paper border-b border-line p-4 flex items-center justify-between z-10">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          <button
            onClick={onClose}
            className="ml-auto text-ink-soft hover:text-ink transition text-2xl leading-none"
            aria-label={closeLabel}
          >
            ×
          </button>
        </div>
        <div className="p-4">{children}</div>
      </aside>
    </>
  );
}
