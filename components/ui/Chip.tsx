'use client';
import React from 'react';

interface ChipProps {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
  color?: string;
}

/** 可切换的筛选标签；删除按钮与主按钮并列，避免按钮嵌套 */
export function Chip({ children, active = false, onClick, onRemove, removeLabel = '×', color }: ChipProps) {
  const styles = active
    ? 'bg-teal text-paper-light border-teal'
    : 'bg-paper-light text-ink-soft hover:bg-paper-deep border-line';
  return (
    <span className={'inline-flex items-center rounded-full border text-sm transition-colors ' + styles}>
      <button type="button" onClick={onClick} aria-pressed={active} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full">
        {color && <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full border border-ink/20" style={{ background: color }} />}
        <span>{children}</span>
      </button>
      {onRemove && active && (
        <button
          type="button"
          onClick={onRemove}
          className="-ml-1 mr-1 hover:bg-paper-light/20 rounded-full w-5 h-5 flex items-center justify-center"
          aria-label={removeLabel}
        >
          ×
        </button>
      )}
    </span>
  );
}
