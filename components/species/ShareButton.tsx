'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';

/** 优先调用系统分享，不支持时复制链接 */
export function ShareButton({ title, label, copiedLabel }: { title: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  const onShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* 用户取消分享时忽略 */
    }
  };
  return (
    <Button variant="secondary" size="sm" onClick={onShare} aria-live="polite">
      {copied ? copiedLabel : label}
    </Button>
  );
}
