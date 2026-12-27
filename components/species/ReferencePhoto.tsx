'use client';
import { useState } from 'react';
import { SAMPLE_PHOTOS } from '@/lib/data/samplePhotos';
import { type Species, type Locale } from '@/lib/data/schema';
import { messagesFor } from '@/lib/i18n/messages';
import { fmt } from '@/lib/i18n/dictionary';
import { FieldIcon } from '@/components/ui/FieldIcon';

export function ReferencePhoto({
  id,
  photo,
  locale,
  alt,
}: {
  id: string;
  photo: Species['photo'];
  locale: Locale;
  alt: string;
}) {
  const sample = SAMPLE_PHOTOS.find((p) => p.id === id);
  const [show, setShow] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = messagesFor(locale).species;
  const ref = sample ?? photo;
  const zh = locale === 'zh';
  if (!ref) return <p className="text-sm text-ink-soft">{t.noPhoto}</p>;
  return (
    <figure className="reference-photo">
      <h2 className="hand text-xl">{t.photo}</h2>
      {(!sample && !show) || failed ? (
        <button
          type="button"
          onClick={() => {
            setShow(true);
            setFailed(false);
          }}
          className="field-link"
        >
          <FieldIcon name="camera" />
          {failed
            ? zh
              ? '加载失败，联网后重试'
              : 'Retry when online'
            : zh
              ? '联网查看实拍照片'
              : 'Load photo online'}
        </button>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- 本机样本优先；外部照片只在用户主动选择后请求。
        <img src={sample?.src ?? photo?.url} alt={alt} loading="lazy" onError={() => setFailed(true)} />
      )}
      <figcaption>
        <a href={ref.source} target="_blank" rel="noopener noreferrer">
          {fmt(t.photoCredit, { author: ref.author, license: ref.license })} ↗
        </a>
      </figcaption>
    </figure>
  );
}
