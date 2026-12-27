'use client';

import Link from 'next/link';
import {create} from 'zustand';
import {BirdName} from '@/components/bird/BirdName';
import type {IndexEntry, Locale} from '@/lib/data/schema';

type Signal = {id: string | null; label: string; score: number};
type Signals = {photo: Signal[]; sound: Signal[]; caution: boolean};
// Session memory only: no image, blob, settings or coordinates are stored here.
export const useEvidence = create<Signals>(() => ({photo: [], sound: [], caution: false}));

export function Evidence({locale, from, byId}: {locale:Locale; from:'sound'|'photo'; byId:Map<string,IndexEntry>}) {
  const {photo,sound,caution} = useEvidence();
  const zh = locale === 'zh';
  const both = !!photo.length && !!sound.length;
  const same = both && !!photo[0].id && photo[0].id === sound[0].id;
  const shared = photo.find(p=>p.id && sound.some(s=>s.id===p.id));
  const name = (item: Signal) => {
    const entry = item.id ? byId.get(item.id) : undefined;
    return entry ? <BirdName names={entry.names} locale={locale} /> : item.label;
  };
  const soundFirst = from==='sound';
  return (
    <aside className="evidence-pair paper-card p-4 text-sm" data-testid="evidence">
      <h3>{zh?'照片与声音 · 分开看证据':'Compare photo and sound'}</h3>
      {both && <>
        <dl>{[photo,sound].map((list,i)=><div key={i}>
          <dt>{(zh?['照片首选','声音首选']:['Photo','Sound'])[i]}</dt>
          <dd>{name(list[0])} · {Math.round(list[0].score*100)}%</dd>
        </div>)}</dl>
        <p>{same ? (zh?'首选相同，仍需核对现场特征。':'Same first candidate; check field marks.')
            : shared ? <>{zh?'首选不一致，前三共有候选：':'Different first choices. Shared top-three candidate: '}{name(shared)}</>
            : (zh?'两组前三不一致，请核实是否为同一只鸟。':'No top-three overlap. Check whether the same bird is involved.')}</p>
        <small>{(caution||photo[0].score<.5) && (zh?'证据偏弱。':'Weak evidence. ')}{zh?'仅对照本次浏览最近的两笔结果，分数不相加。':'Latest results this session. Scores are not combined.'}</small>
      </>}
      {!both && <p>{zh?'只对照同一次观察；切换页面不会自动上传文件。':'Use the same sighting. Changing pages never uploads files.'}</p>}
      <Link className="field-link" href={'/'+locale+(soundFirst?'/identify':'/listen')}>
        {soundFirst?(zh?'去照片识别':'Open photo ID'):(zh?'去听音识鸟':'Open sound ID')} →
      </Link>
    </aside>
  );
}
