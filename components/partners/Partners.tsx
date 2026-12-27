'use client';
import Link from 'next/link';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react';
import Image from 'next/image';
import { BirdName } from '@/components/bird/BirdName';
import { FieldIcon } from '@/components/ui/FieldIcon';
import { mapPath } from '@/lib/data/journey';
import type { Locale } from '@/lib/data/schema';
import { PilotBuilder } from './PilotBuilder';
import type { Exhibit, Plan, Scene } from './offers';
import s from './partners.module.css';

type Props = {
  locale: Locale;
  plans: Record<Scene, Plan>;
  samples: Record<Scene, Exhibit>;
};

// 首页同一段本地云雀录音；不创建第二份裁剪文件。
function Skylark({
  src,
  zh,
  controller,
}: {
  src: string;
  zh: boolean;
  controller: RefObject<{ pause: () => void } | null>;
}) {
  const player = useRef<HTMLAudioElement>(null);
  useImperativeHandle(controller, () => ({ pause: () => player.current?.pause() }), []);
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'ended' | 'error'>('ready');
  const start = 10.15,
    end = start + 3;
  useEffect(() => {
    const audio = player.current;
    const stop = () => {
      if (document.hidden) audio?.pause();
    };
    document.addEventListener('visibilitychange', stop);
    return () => {
      document.removeEventListener('visibilitychange', stop);
      audio?.pause();
    };
  }, [player]);
  function toggle() {
    const audio = player.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (state !== 'paused') audio.currentTime = start;
    void audio.play().catch((e) => {
      if (e.name !== 'AbortError') setState('error');
    });
  }
  const labels = zh
    ? {
        ready: '听 3 秒云雀',
        playing: '暂停试听',
        paused: '继续试听',
        ended: '重听云雀',
        error: '播放失败，重试',
      }
    : { ready: 'Skylark · 3s', playing: 'Pause', paused: 'Resume', ended: 'Replay', error: 'Retry audio' };
  return (
    <>
      <audio
        ref={player}
        src={src}
        preload="none"
        onPlay={() => setState('playing')}
        onPause={(e) => setState(e.currentTarget.currentTime >= end ? 'ended' : 'paused')}
        onError={() => setState('error')}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= end) e.currentTarget.pause();
        }}
      />
      <button className={s.hush} type="button" aria-pressed={state === 'playing'} onClick={toggle}>
        <FieldIcon name={state === 'playing' ? 'pause' : 'sound'} size={19} />
        {labels[state]}
      </button>
    </>
  );
}

function Chart({
  locale,
  months,
  month,
  base,
  select,
}: {
  locale: Locale;
  months: number[];
  month: number;
  base: number;
  select: (value: number) => void;
}) {
  const zh = locale === 'zh';
  const [answer, choose] = useState<'reports' | 'population' | null>(null);
  const high = Math.max(...months, 1);
  const difference = Math.abs(months[month - 1] - months[base - 1]).toLocaleString(locale);
  const correct = answer === 'reports';
  const note = zh
    ? (correct ? '答对了。' : '再看单位。') +
      month +
      ' 月与 ' +
      base +
      ' 月相差 ' +
      difference +
      ' 条记录。观测次数和覆盖地区也会影响记录量，不能直接推断种群数量。'
    : (correct ? 'Correct. ' : 'Check the units. ') +
      'The counts differ by ' +
      difference +
      ' records. Survey effort and location affect reports, so the chart cannot tell us population size.';
  return (
    <div className={s.weather}>
      <div className={s.seasonValues} aria-live="polite">
        {[month, base].map((m) => (
          <div key={m}>
            <div className={s.monthName}>{monthName(m, locale)}</div>
            <strong>{months[m - 1].toLocaleString(locale)}</strong>
          </div>
        ))}
        <div className={s.unit}>{zh ? '单位　条' : 'Records'}</div>
      </div>
      <div className={s.calendar} role="group" aria-label={zh ? '选择比较月份' : 'Choose a month'}>
        {months.map((value, i) => {
          const m = i + 1;
          const label =
            monthName(m, locale) +
            ' · ' +
            value.toLocaleString(locale) +
            (zh ? ' 条记录' : ' records') +
            (m === base ? (zh ? '，对照月' : ', reference') : '');
          return (
            <button
              key={m}
              type="button"
              className={m === base ? s.versus : undefined}
              title={label}
              aria-label={label}
              aria-pressed={month === m}
              onClick={() => {
                select(m);
                choose(null);
              }}
            >
              <i style={{ '--bar': (100 * value) / high + '%' } as CSSProperties} />
              <span>{m}</span>
            </button>
          );
        })}
      </div>
      <div className={s.tableCaption}>
        <span>{zh ? 'GBIF 观测记录 · 作品快照' : 'GBIF · Atlas snapshot'}</span>
        <span>{zh ? '点柱切换月份' : 'Select a bar'}</span>
      </div>
      <div className={s.poll} role="group" aria-labelledby="chart-prompt">
        <b id="chart-prompt">{zh ? '图中能看出什么？' : 'What differs?'}</b>
        <button type="button" aria-pressed={answer === 'population'} onClick={() => choose('population')}>
          {zh ? '种群数量变化' : 'Population size'}
        </button>
        <button type="button" aria-pressed={correct} onClick={() => choose('reports')}>
          {zh ? '记录条数差异' : 'Record counts'}
        </button>
      </div>
      <p role="status" className={s.answer} data-ok={answer ? correct : undefined}>
        {answer ? note : zh ? '试着选一项，再看看理由。' : 'Choose one to see why.'}
      </p>
    </div>
  );
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
function monthName(month: number, locale: Locale) {
  return locale === 'zh' ? month + ' 月' : MONTHS[month - 1];
}

// Direct preview links can open either scene. The rest of this form stays in tab memory.
function watchScene(refresh: () => void) {
  window.addEventListener('popstate', refresh);
  window.addEventListener('atlas:partner', refresh);
  return () => {
    window.removeEventListener('popstate', refresh);
    window.removeEventListener('atlas:partner', refresh);
  };
}
function currentScene(): Scene {
  return new URLSearchParams(location.search).get('scene') === 'venue' ? 'venue' : 'school';
}
function switchScene(scene: Scene) {
  if (scene === currentScene()) return;
  const url = new URL(location.href);
  url.searchParams.set('scene', scene);
  if ((scene === 'school' && url.hash === '#exhibit') || (scene === 'venue' && url.hash === '#exercise')) {
    url.hash = '';
  }
  history.replaceState(null, '', url);
  window.dispatchEvent(new Event('atlas:partner'));
}

export function Partners({ locale, plans, samples }: Props) {
  const zh = locale === 'zh';
  const scene = useSyncExternalStore<Scene>(watchScene, currentScene, () => 'school');
  // 预渲染默认是学校场景，浏览器初次定位时可能还没有展馆节点。
  useEffect(() => {
    if (scene !== 'venue' || !['#exhibit', '#create', '#permissions'].includes(location.hash)) return;
    const hash = location.hash;
    const frame = requestAnimationFrame(() => {
      if (location.hash === hash) {
        document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [scene, locale]);
  const player = useRef<{ pause: () => void }>(null);
  const [month, setMonth] = useState(4);
  function change(next: Scene) {
    if (next !== scene) {
      player.current?.pause();
      switchScene(next);
    }
  }
  const school = scene === 'school',
    plan = plans[scene],
    bird = samples[scene];
  const base = month === 8 ? 4 : 8;
  const selected = monthName(month, locale),
    reference = monthName(base, locale);
  const audio = school ? bird.audio : null;
  const title = zh ? selected + ' 的云雀，\n真的更多吗？' : 'Are there more skylarks in ' + selected + '?';
  const exercise = zh
    ? '选一个月份，与 ' + reference + ' 对照。记录数有差别，能不能说明野外的鸟也变多了？'
    : 'Choose a month and compare it with ' + reference + '. Do more records mean more birds in the wild?';
  const comparison = !school
    ? ''
    : [month, base]
        .map(
          (m) =>
            monthName(m, locale) +
            (zh ? '（' : ' (') +
            bird.months[m - 1].toLocaleString(locale) +
            (zh ? ' 条）' : ' records)'),
        )
        .join(zh ? '与' : ' and ');
  return (
    <div className={s.partner} data-case={scene} data-partner-pilot="">
      <section className={s.partnerHero} aria-labelledby="partner-title">
        <div className={s.heroPrint} aria-hidden />
        <div className={s.lined + ' ' + s.heroBrief} key={scene}>
          <p className={s.eyebrow}>{zh ? '商业合作　/　机构试点' : 'Partnerships  /  Pilot programs'}</p>
          <h1 id="partner-title">{plan.title}</h1>
          <p className={s.heroSummary}>{plan.desc}</p>
          <div className={s.choiceLine}>
            <a className={s.inkCta} href="#create">
              {zh ? '定制试点方案' : 'Plan a pilot'}
              <FieldIcon name="down" size={17} />
            </a>
            {audio ? (
              <Skylark src={audio.src} zh={zh} controller={player} />
            ) : (
              <a className={s.hush} href={school ? '#exercise' : '#exhibit'}>
                <FieldIcon name="play" size={16} />
                {school ? (zh ? '试试读图' : 'Try the chart') : zh ? '看展馆效果' : 'Preview the exhibit'}
              </a>
            )}
          </div>
        </div>
        <div className={s.landCaption}>
          <BirdName names={bird.names} locale={locale} />
          {audio && (
            <a href="#permissions">
              {zh ? '录音署名' : 'Audio credit'}
              <FieldIcon name="down" size={13} />
            </a>
          )}
        </div>
      </section>
      <div className={s.offerStrip}>
        <div className={s.lined}>
          <div className={s.choice} role="group" aria-label={zh ? '切换合作场景' : 'Choose a partnership'}>
            {(['school', 'venue'] as const).map((id, i) => (
              <button key={id} type="button" aria-pressed={scene === id} onClick={() => change(id)}>
                <i aria-hidden>0{i + 1}</i>
                {plans[id].name}
              </button>
            ))}
          </div>
          <p className={s.quietNote}>
            {zh ? '试点提案' : 'Proposal'}
            <span>{zh ? '　·　非签约案例' : ' · Not a signed contract'}</span>
          </p>
        </div>
      </div>
      {!school ? (
        <section id="exhibit" className={s.exhibit} aria-labelledby="exhibit-title">
          <div className={s.lined + ' ' + s.exhibitWrap}>
            <figure className={s.hall}>
              <a
                className={s.figureBtn}
                href="/exhibit/atlas-display.png"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={zh ? '在新标签页查看投屏效果大图' : 'View the full rendering in a new tab'}
              >
                <Image
                  src="/exhibit/atlas-display.png"
                  width={1672}
                  height={941}
                  unoptimized
                  loading="eager"
                  alt={
                    zh
                      ? '自然保护展馆的屏幕展示《羽迹》首页与展翅的丹顶鹤'
                      : 'A red-crowned crane on the AvianAtlas homepage at a nature centre'
                  }
                />
                <span>
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden
                  >
                    <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" />
                  </svg>
                </span>
              </a>
              <figcaption>
                {zh
                  ? '自然保护展馆 · AI 场景模拟，非现场实拍'
                  : 'Nature centre · AI concept rendering, not an installed exhibit'}
              </figcaption>
            </figure>
            <div className={s.exhibitCopy}>
              <p className={s.eyebrow}>{plan.lead}</p>
              <h2 id="exhibit-title">{zh ? '图鉴上大屏' : 'On the big screen'}</h2>
              <p>
                {zh
                  ? '大屏直接展示《羽迹》首页。打开图鉴地图，搜索「丹顶鹤」，就能查看它的分布和物种详情。'
                  : 'Open the atlas from the homepage, search for the red-crowned crane and explore its range and species profile.'}
              </p>
              <ul>
                <li>
                  <Link href={'/' + locale + '/atlas'} prefetch={false}>
                    {zh ? '图鉴地图' : 'Atlas'}
                  </Link>
                </li>
                <li>
                  <Link href={'/' + locale + '/species/' + bird.id} prefetch={false}>
                    {zh ? '丹顶鹤图鉴' : 'Crane profile'}
                  </Link>
                </li>
                <li>
                  <Link href={'/' + locale + '/endangered'} prefetch={false}>
                    {zh ? '濒危名录' : 'Red List'}
                  </Link>
                </li>
              </ul>
              <Link href={'/' + locale} className={s.visit} prefetch={false}>
                {zh ? '打开羽迹首页' : 'Open AvianAtlas'}
                <FieldIcon name="arrow" size={20} />
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section id="exercise" className={[s.lined, s.exercise, s.duo].join(' ')} key={scene + '-chart'}>
          <div className={s.question}>
            <p className={s.eyebrow}>{plan.lead}</p>
            <h2>{title}</h2>
            <p>{exercise}</p>
            <div className={s.practiceLinks}>
              <Link prefetch={false} className={s.intext} href={mapPath(locale, bird.id, month)}>
                {zh ? '看 ' + selected + ' 分布' : selected + ' map'}
                <FieldIcon name="map" size={16} />
              </Link>
              <Link prefetch={false} className={s.intext} href={'/' + locale + '/species/' + bird.id}>
                {zh ? '核对图鉴资料' : 'Species profile'}
                <FieldIcon name="arrow" size={16} />
              </Link>
            </div>
          </div>
          <Chart locale={locale} months={bird.months} month={month} base={base} select={setMonth} />
        </section>
      )}
      <section className={s.giving}>
        <div className={s.lined + ' ' + s.delivery}>
          <div className={s.giveCopy}>
            <p className={s.eyebrow}>
              {plan.name}
              {zh ? '　/　服务范围' : '  /  Scope'}
            </p>
            <h2>{plan.head}</h2>
            <p>{plan.description}</p>
          </div>
          <ol className={s.steps}>
            {plan.steps.map(([name, details], i) => (
              <li key={name}>
                <i aria-hidden>0{i + 1}</i>
                <div>
                  <h3>{name}</h3>
                  <p>{details}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className={s.scopeRow}>
            <p>
              <b>{zh ? '谁来采购' : 'Who commissions it'}</b>
              {plan.payor}
            </p>
            <p>
              <b>{zh ? '怎么计价' : 'Fee structure'}</b>
              {plan.measure}
            </p>
            <p>
              <b>{zh ? '下一步' : 'Next step'}</b>
              {plan.follow}
            </p>
          </div>
        </div>
      </section>
      <PilotBuilder
        locale={locale}
        plans={plans}
        scene={scene}
        change={change}
        bird={bird}
        comparison={comparison}
        stop={() => player.current?.pause()}
      />
      <aside id="permissions" className={s.notice}>
        <div className={s.lined}>
          <h3>{zh ? '合作边界' : 'Usage limits'}</h3>
          <div>
            <p>
              {zh
                ? '个人图鉴保持免费。机构服务针对备课、展陈适配、培训和维护，需先核验所含素材、数据和模型的授权。'
                : 'The field guide remains free for individuals. Institutional services cover teaching, display adaptation, training and support, subject to rights clearance.'}
            </p>
            <p>
              {zh
                ? '本试点不包含 BirdNET 商业授权，不提供游客录音、学生照片或珍稀物种精确点位。未完成授权核查，不对外收费交付。'
                : 'No BirdNET commercial licence, visitor audio, pupil photos or precise locations of rare species are included. No paid delivery before clearance.'}
            </p>
            {audio && (
              <p className={s.credit}>
                {zh ? '原声节选 3 秒 · ' : '3-second excerpt · '}
                <a href={audio.source} target="_blank" rel="noopener noreferrer">
                  {audio.author}
                </a>{' '}
                · {audio.license}
              </p>
            )}
          </div>
          <Link prefetch={false} href={'/' + locale + '/about'} className={s.intext}>
            {zh ? '资料与授权' : 'Sources'}
            <FieldIcon name="arrow" size={16} />
          </Link>
        </div>
      </aside>
    </div>
  );
}
