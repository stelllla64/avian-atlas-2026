'use client';
import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export const BUTTON_VARIANTS = {
  primary: 'bg-teal text-paper-light hover:bg-teal/90 active:bg-teal/80 shadow-[0_4px_14px_-4px_rgba(47,111,107,0.35)]',
  secondary: 'bg-paper-light text-ink hover:bg-paper-deep border-[1.5px] border-ink shadow-[0_4px_14px_-6px_rgba(42,39,35,0.18)]',
  ghost: 'text-ink-soft hover:text-ink hover:bg-line/30',
} as const;
export const BUTTON_SIZES = {
  sm: 'px-3 py-1.5 text-sm rounded-md',
  md: 'px-4 py-2 text-base rounded-lg',
  lg: 'px-6 py-3 text-lg rounded-xl',
} as const;
export const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed';

export function Button({ variant = 'primary', size = 'md', className = '', children, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={BUTTON_BASE + ' ' + BUTTON_VARIANTS[variant] + ' ' + BUTTON_SIZES[size] + ' ' + className} {...props}>
      {children}
    </button>
  );
}
