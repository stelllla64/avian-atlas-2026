'use client';
import { useEffect } from 'react';
import { useMapStore } from '@/stores/mapStore';
import { Slider } from '@/components/ui/Slider';
import type {Species} from '@/lib/data/schema';
import { Button } from '@/components/ui/Button';
import { messagesFor } from '@/lib/i18n/messages';
import type { Locale } from '@/lib/data/schema';

interface MigrationControlProps {
  locale: Locale;
  /** 当前选中的物种；播放时会作为迁徙播放对象 */
  selectedId: string | null;
  detail:Species|null;
}

export function MigrationControl({ locale, selectedId,detail }: MigrationControlProps) {
  const t = messagesFor(locale);
  const currentMonth = useMapStore((s) => s.currentMonth);
  const isPlaying = useMapStore((s) => s.isPlaying);
  const setCurrentMonth = useMapStore((s) => s.setCurrentMonth);
  const startMigration = useMapStore((s) => s.startMigration);
  const stopMigration = useMapStore((s) => s.stopMigration);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      const m = useMapStore.getState().currentMonth;
      useMapStore.getState().setCurrentMonth(m >= 12 ? 1 : m + 1);
    }, 900);
    return () => clearInterval(timer);
  }, [isPlaying]);

  const choose=(m:number)=>{stopMigration();setCurrentMonth(m)};
  const zh=locale==='zh';
  useEffect(()=>{
    if(detail&&!detail.monthly){stopMigration();setCurrentMonth(0)}
  },[detail,stopMigration,setCurrentMonth]);
  if(!detail||!selectedId)return null;
  if(!detail.monthly)return <p className="annual-only">{t.atlas.noMonthly}</p>;
  const toggle = () => {
    if (isPlaying) stopMigration();
    else if (selectedId) startMigration(selectedId);
    else useMapStore.setState({ isPlaying: true });
  };

  return (
    <div className="calendar paper-card">
      <div className="calendar-head">
        <strong data-testid="calendar-label">{currentMonth?t.common.months[currentMonth-1]:(zh?'全年':'All year')}</strong>
        <span>{(currentMonth?detail.months[currentMonth-1]:detail.months.reduce((a,b)=>a+b,0)).toLocaleString(zh?'zh-CN':'en-US')} {zh?'条观测记录':'records'}</span>
        <Button variant={isPlaying?'secondary':'primary'} size="sm" onClick={toggle} aria-pressed={isPlaying}>
          {isPlaying ? 'Ⅱ '+t.atlas.pause : '▶ '+(zh?'播放月份':'Play months')}
        </Button>
      </div>
      <Slider value={currentMonth} onChange={choose} min={0} max={12} step={1} label={t.atlas.month} className="month-slider" />
      <div className="calendar-months">{[zh?'全年':'All',...t.common.monthsShort].map((label,i)=><button key={i} type="button" onClick={()=>choose(i)} aria-pressed={currentMonth===i} data-testid={'month-'+i}>{label}</button>)}</div>
      <p>{zh?'颜色深浅代表观测记录的相对密度，不等同于种群数量。':'Colour shows relative record density, not population size.'}
        {detail.migration?.routes.some(r=>r.inferred)&&(zh?' 虚线为推断路线，非个体追踪。':' Dashed lines are inferred routes, not individual tracks.')}
      </p>
    </div>
  );
}
