import { useRef, useState } from 'react';
import Image from 'next/image';
import { BirdName } from '@/components/bird/BirdName';
import { FieldIcon } from '@/components/ui/FieldIcon';
import type { Locale } from '@/lib/data/schema';
import type { Scene, Plan, Exhibit } from './offers';
import s from './partners.module.css';

type Props = {
  locale: Locale;
  scene: Scene;
  change: (scene: Scene) => void;
  plans: Record<Scene, Plan>;
  bird: Exhibit;
  comparison: string;
  stop: () => void;
};

const defaults = { count: 1, duration: 1, condition: 0, flat: '', per: '' };

export function PilotBuilder({ locale, scene, change, plans, bird, comparison, stop }: Props) {
  const [inputs, setInputs] = useState({ school: defaults, venue: { ...defaults, condition: 1 } });
  const dialog = useRef<HTMLDialogElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const school = scene === 'school',
    zh = locale === 'zh',
    plan = plans[scene];
  const { count, duration, condition, flat, per } = inputs[scene];
  const update = (values: Partial<typeof defaults>) =>
    setInputs((prev) => ({ ...prev, [scene]: { ...prev[scene], ...values } }));
  const scale = (n: number) =>
    n +
    ' ' +
    (zh
      ? school
        ? '班'
        : '个展位'
      : school
        ? n === 1
          ? 'class'
          : 'classes'
        : n === 1
          ? 'station'
          : 'stations');
  const money = (n: number) => '¥ ' + n.toLocaleString(locale);
  const valid = [flat, per].every((v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 10000000));
  const budget =
    valid && flat && per
      ? money(+flat) + ' + ' + count + ' × ' + money(+per) + ' = ' + money(+flat + count * +per)
      : null;
  const unpriced = zh ? '待双方核价，尚未报价。' : 'Pending review. No quote issued.';
  const warning = zh ? '请填写 0 至 10,000,000 的整数。' : 'Use whole numbers from 0 to 10,000,000.';
  const audio = school && condition === 0 ? bird.audio : null;
  const sheet = (
    <article className={s.pilot}>
      <header>
        <span>
          羽迹　<i>AvianAtlas</i>
        </span>
        <span>{zh ? '机构试点建议书　/　审阅稿' : 'Pilot proposal  /  Draft'}</span>
      </header>
      <div className={s.pTop}>
        <div>
          <p>
            {plan.name}　/　
            <BirdName names={bird.names} locale={locale} />
          </p>
          <h2>{plan.theme}</h2>
          <div className={s.pTags}>
            {[scale(count), plan.durations[duration], plan.conditions[condition]].join('　·　')}
          </div>
        </div>
        {bird.illustration && (
          <Image src={bird.illustration} alt="" unoptimized loading="eager" width={145} height={122} />
        )}
      </div>
      <h3>01　{zh ? '目标与流程' : 'Aim and activity'}</h3>
      <p>{plan.purpose}</p>
      <p>
        {plan.activities[condition]}
        {school && (
          <>
            {zh ? ' 对比 ' : ' Compare '}
            {comparison}
            {zh ? '，请参与者解释为何不能由此推断种群数量。' : '. Why can’t we infer population size?'}
          </>
        )}
      </p>
      <p>
        {!school
          ? zh
            ? '沿用《羽迹》首页和原有导航。开馆前检查全屏显示与地图缩放，讲解结束后返回首页。'
            : 'Use the original homepage and navigation. Check full-screen display and map zoom before opening. Return home after the tour.'
          : condition === 2
            ? zh
              ? '现场只用核准的离线图表，不依赖在线问答。'
              : 'Use approved offline charts only. No online Q&A.'
            : zh
              ? '备好本地静态图表，设备异常时改用纸质对照单。'
              : 'Keep local charts and paper copies as a fallback.'}
      </p>
      <h3>02　{zh ? '分工与交付' : 'Responsibilities and materials'}</h3>
      <p>{plan.host}</p>
      <p>
        {zh ? '交付：' : 'Includes: '}
        {plan.steps.map(([title]) => title).join(zh ? '、' : ', ')}
        {zh ? '。' : '. '}
        {!school ? null : audio ? (
          <>
            {zh ? '录音节选：' : 'Excerpt: '}
            <a href={audio.source}>{audio.author}</a> · {audio.license}
          </>
        ) : zh ? (
          '本次采用无声版。'
        ) : (
          'Silent version.'
        )}
      </p>
      <h3>03　{zh ? '建议验收目标' : 'Suggested success criteria'}</h3>
      <p>{plan.test}</p>
      <p>{plan.follow}</p>
      <h3>04　{zh ? '服务预算与边界' : 'Budget and limits'}</h3>
      <p>
        {plan.measure}
        {zh ? '。' : '. '}
        {budget ? budget + (zh ? '（仅试算，非报价）' : ' (estimate only, not a quote)') : unpriced}
      </p>
      <p>
        {zh
          ? '不含硬件采购、差旅和第三方授权费。授权核验前不作收费交付，不包含 BirdNET 商业使用权，不收集个人影像、声音或精确位置。'
          : 'Excludes hardware, travel, third-party fees and commercial BirdNET rights. Clear rights before charging. No personal images, recordings or precise locations collected.'}
      </p>
      <footer>
        {zh
          ? '来源：羽迹图鉴 · GBIF 站内观测快照，非实时数据。图版为 AI 插画。此页为讨论稿，不是成交合同或已达成的成效。'
          : 'Source: AvianAtlas · GBIF snapshot, not live data. AI illustration. Discussion draft, not a contract or achieved results.'}
      </footer>
    </article>
  );
  return (
    <>
      <section className={s.lined + ' ' + s.maker} id="create">
        <div className={s.ask}>
          <p className={s.eyebrow}>
            {zh ? '一页试点书　/　按需生成' : 'One-page proposal  /  Local preview'}
          </p>
          <h2>{zh ? '先试一次，\n再决定是否扩大。' : 'Try it before scaling up.'}</h2>
          <p>
            {zh
              ? school
                ? '选好试点规模和使用条件，即可在本机生成一页方案。不用填写电话或学校名称。'
                : '选择展位数量、试展周期和现场设备，在本机生成一页方案。不用填写电话或场馆名称。'
              : 'Choose the scale and setup to create a one-page proposal on this device. No contact details required.'}
          </p>
          <a className={s.intext} href={school ? '#exercise' : '#exhibit'}>
            {school ? (zh ? '调整读图月份' : 'Change months') : zh ? '查看投屏效果' : 'Preview the display'}
            <FieldIcon name="map" size={16} />
          </a>
          <p className={s.credit}>
            {school ? comparison : zh ? '首页 → 图鉴地图 → 丹顶鹤详情' : 'Home → Atlas → Crane profile'}
          </p>
        </div>
        <form
          className={s.briefForm}
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) {
              if (details.current) details.current.open = true;
              return;
            }
            stop();
            dialog.current?.showModal();
            if (slot.current) slot.current.scrollTop = 0;
          }}
        >
          <fieldset className={s.formSet}>
            <legend>{zh ? '合作场景' : 'Partnership'}</legend>
            <div className={s.formMode}>
              {(['school', 'venue'] as const).map((key) => (
                <label key={key}>
                  <input
                    type="radio"
                    name="proposal"
                    value={key}
                    checked={key === scene}
                    onChange={() => change(key)}
                  />
                  {plans[key].name}
                </label>
              ))}
            </div>
          </fieldset>
          <div className={s.duoInput}>
            <label>
              <span>{zh ? (school ? '试点班级' : '试点展位') : school ? 'Classes' : 'Stations'}</span>
              <select value={count} onChange={(e) => update({ count: +e.target.value })}>
                {Array.from({ length: school ? 6 : 4 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {scale(i + 1)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                {zh ? (school ? '单班课时' : '试展周期') : school ? 'Lesson length' : 'Trial period'}
              </span>
              <select value={duration} onChange={(e) => update({ duration: +e.target.value })}>
                {plan.durations.map((v, i) => (
                  <option key={v} value={i}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={s.lineSelect}>
            {zh ? '现场条件' : 'On-site setup'}
            <select value={condition} onChange={(e) => update({ condition: +e.target.value })}>
              {plan.conditions.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <details className={s.costs} ref={details}>
            <summary>
              {zh ? '估算服务预算' : 'Estimate costs'}
              <span>{zh ? '可选 · 仅本页计算' : 'Optional · Local only'}</span>
            </summary>
            <p>
              {zh
                ? school
                  ? '筹备费 + 班数 × 单班服务费。仅作试算，不是报价。'
                  : '筹备费 + 展位数 × 单展位适配费。仅作试算，不是报价。'
                : 'Setup + units × unit fee. Estimate only, not a quote.'}
            </p>
            <div className={s.duoInput}>
              {(['flat', 'per'] as const).map((key) => (
                <label key={key}>
                  <span>
                    {key === 'flat'
                      ? zh
                        ? '一次性筹备费（元）'
                        : 'Setup (CNY)'
                      : zh
                        ? school
                          ? '单班服务费（元）'
                          : '单展位适配费（元）'
                        : school
                          ? 'Per class (CNY)'
                          : 'Per station (CNY)'}
                  </span>
                  <input
                    inputMode="numeric"
                    aria-describedby="pilot-budget"
                    value={inputs[scene][key]}
                    placeholder={zh ? '待核价' : 'TBD'}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <output id="pilot-budget" aria-live="polite">
              {valid ? (budget ?? unpriced) : warning}
            </output>
          </details>
          <button type="submit" className={s.inkCta + ' ' + s.produce}>
            {zh ? '生成一页试点书' : 'Create proposal'}
            <FieldIcon name="book" />
          </button>
          <p className={s.formDisclose}>
            {zh
              ? '本页不收款，不提交个人信息，预算仅在本机计算。'
              : 'No payments or personal data submission. Estimates stay on this device.'}
          </p>
        </form>
      </section>
      <dialog ref={dialog} className={s.sheetDrawer} aria-labelledby="proposal-title">
        <div className={s.dialogRail}>
          <div>
            <b id="proposal-title">{zh ? '一页试点书' : 'Pilot proposal'}</b>
            <span>{zh ? '在打印窗口选择「另存为 PDF」' : 'Select “Save as PDF” in the print dialog'}</span>
          </div>
          <button
            className={s.smallX}
            type="button"
            aria-label={zh ? '关闭试点书' : 'Close proposal'}
            onClick={() => dialog.current?.close()}
          >
            <FieldIcon name="close" />
          </button>
        </div>
        <div className={s.paperSlot} ref={slot}>
          {sheet}
        </div>
        <div className={s.dialogBottom}>
          <button type="button" onClick={() => dialog.current?.close()}>
            {zh ? '调整选项' : 'Edit choices'}
          </button>
          <button type="button" className={s.printIt} onClick={() => window.print()}>
            <FieldIcon name="book" />
            {zh ? '打印或另存为 PDF' : 'Print or save PDF'}
          </button>
        </div>
      </dialog>
      <div className={s.paperPrint} aria-hidden>
        {sheet}
      </div>
      <style media="print">{`
    @page {size:A4 portrait;margin:14mm 17mm}
    html:has([data-partner-pilot]), body:has([data-partner-pilot]), main:has([data-partner-pilot]){
      margin:0!important;padding:0!important;background:white!important;overflow:visible!important;min-height:0!important;height:auto!important;display:block!important
    }
    body:has([data-partner-pilot])>*:not(main), main:has([data-partner-pilot])>*:not([data-partner-pilot]), body:has([data-partner-pilot]):before{display:none!important}
  `}</style>
    </>
  );
}
