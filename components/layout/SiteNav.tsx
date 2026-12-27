'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useEffect,useRef } from 'react';
import type { Locale } from '@/lib/data/schema';
import { switchLocalePath } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import { FieldIcon } from '../ui/FieldIcon';

const ITEMS = ['atlas','endangered','identify','listen','quiz','chat','favorites','partners','settings','about'] as const;

/** 宽屏保留原入口；窄屏把次要功能收入展开菜单，不再横向挤压。 */
export function SiteNav({ locale }: { locale: Locale }) {
  const pathname = usePathname() ?? '/' + locale;
  const router = useRouter();
  const t = messagesFor(locale);
  const zh = locale==='zh';
  const other: Locale = zh ? 'en' : 'zh';
  const languagePath = switchLocalePath(pathname, other);
  const home = pathname==='/'+locale;
  const [open,setOpen]=useState(false);
  const nav=useRef<HTMLElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus()}};
    const outside=(e:PointerEvent)=>{if(!nav.current?.contains(e.target as Node))setOpen(false)};
    window.addEventListener('keydown',key);
    window.addEventListener('pointerdown',outside);
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('pointerdown',outside)};
  },[open]);
  useEffect(()=>{
    const node=nav.current;
    const onScroll=()=>node?.toggleAttribute('data-scroll',window.scrollY>34);
    onScroll();
    window.addEventListener('scroll',onScroll,{passive:true});
    return ()=>window.removeEventListener('scroll',onScroll);
  },[pathname]);
  const link=(key:typeof ITEMS[number])=>{
    const href='/'+locale+'/'+key;
    const active=pathname===href || pathname.startsWith(href+'/');
    return <Link prefetch={false} key={key} href={href} onClick={()=>setOpen(false)} className={'nav-link nav-'+key} aria-current={active?'page':undefined}>
      {key==='favorites'&&<FieldIcon name="bookmark" size={16}/>}
      {key==='partners'&&<span aria-hidden className="size-1.5 rotate-45 bg-vermilion"/>}
      {t.nav[key]}</Link>
  };
  return <nav ref={nav} aria-label={t.common.brandSub} className={'site-nav fixed top-0 inset-x-0 z-50 '+(home?'site-home':'')}>
    <div className="nav-shell">
      <Link href={'/'+locale} className="brand-lock" onClick={()=>setOpen(false)}><span className="hand brand-mark">{t.common.brand}</span><span className="brand-cap">{t.common.brandSub}</span></Link>
      <div className="nav-pages">{ITEMS.slice(0,7).map(link)}</div>
      <div className="nav-tools">
        <button ref={trigger} type="button" className="nav-more" aria-label={zh?'更多':'More'} aria-controls="field-more" aria-expanded={open} onClick={()=>setOpen(!open)}>
          <span className="nav-more-label">{zh?'更多':'More'}</span><FieldIcon name={open?'close':'menu'} size={19}/>
        </button>
        <Link prefetch={false} href={languagePath} replace onClick={()=>setOpen(false)}
          onNavigate={(event)=>{
            // 图鉴和合作页会在原地改写查询串，切换时以当前地址为准。
            const { search, hash } = window.location;
            if (!search && !hash) return;
            event.preventDefault();
            router.replace(languagePath + search + hash);
          }}
          className="nav-lang" lang={other==='zh'?'zh-CN':'en'} hrefLang={other==='zh'?'zh-CN':'en'} aria-label={t.common.switchLang}>
          <FieldIcon name="globe" size={16}/>{zh?'EN':'中文'}</Link>
      </div>
      <div id="field-more" hidden={!open} className="nav-fly">{ITEMS.map(link)}</div>
    </div>
  </nav>;
}
