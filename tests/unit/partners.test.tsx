import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Partners } from '@/components/partners/Partners';
import { offers } from '@/components/partners/offers';
import school from '@/public/data/species/alauda-arvensis.json';
import venue from '@/public/data/species/grus-japonensis.json';

function open(locale: 'zh' | 'en') {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  return render(<Partners locale={locale} plans={offers[locale]} samples={{ school, venue }} />);
}
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
});

describe('机构试点', () => {
  it('展馆投屏直接使用原站首页和图鉴，不嵌入独立页面或答题图表', () => {
    window.history.replaceState(null, '', '/zh/partners?scene=venue');
    const { container } = open('zh');
    expect(screen.getByRole('link', { name: '打开羽迹首页' })).toHaveAttribute('href', '/zh');
    expect(screen.getByRole('link', { name: '图鉴地图' })).toHaveAttribute('href', '/zh/atlas');
    expect(screen.getByRole('link', { name: '濒危名录' })).toHaveAttribute('href', '/zh/endangered');
    expect(container.querySelector('iframe, #exercise, [aria-labelledby="gallery-title"]')).toBeNull();
    expect(container.querySelector('dialog')).toHaveTextContent('大屏投影 · 讲解员操作');
    expect(container.querySelector('dialog')).not.toHaveTextContent('对比');
    fireEvent.click(screen.getByRole('button', { name: '学校研学' }));
    expect(window.location.search).toBe('?scene=school');
    expect(container.querySelector('#exhibit')).toBeNull();
    expect(container.querySelector('#exercise')).toBeInTheDocument();
  });

  it('选择对照月后反向比较、联动地图，题目只解释记录数差异', () => {
    open('zh');
    fireEvent.click(screen.getByRole('button', { name: /8 月 .*对照月/ }));
    expect(screen.getByRole('link', { name: '看 8 月 分布' })).toHaveAttribute(
      'href',
      '/zh/atlas?bird=alauda-arvensis&month=8',
    );
    fireEvent.click(screen.getByRole('button', { name: '记录条数差异' }));
    expect(screen.getByText(/答对了。/)).toHaveTextContent('508,965');
    fireEvent.click(screen.getByRole('button', { name: '场馆展陈' }));
    expect(screen.getByRole('link', { name: '丹顶鹤图鉴' })).toHaveAttribute(
      'href',
      '/zh/species/grus-japonensis',
    );
    expect(document.querySelector('audio')).toBeNull();
  });

  it('分场景试算预算；无声模式不写入录音，非法金额不能生成', () => {
    const { container } = open('en');
    const dialog = container.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    const fill = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByText('Optional · Local only'));
    fill(/^Classes/, '3');
    fill(/Setup \(CNY\)/, '1000');
    fill(/Per class/, '200');
    fill(/On-site setup/, '1');
    fireEvent.click(screen.getByRole('button', { name: 'Create proposal' }));
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialog).toHaveTextContent('¥ 1,000 + 3 × ¥ 200 = ¥ 1,600');
    expect(dialog).toHaveTextContent('Silent version');
    expect(dialog).not.toHaveTextContent('Excerpt:');
    fireEvent.click(screen.getByRole('button', { name: 'Exhibitions' }));
    expect(dialog).toHaveTextContent('Pending review');
    expect(screen.getByRole('link', { name: 'Open AvianAtlas' })).toHaveAttribute('href', '/en');
    expect(dialog).not.toHaveTextContent('Silent version');
    fill(/Per station/, '-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create proposal' }));
    expect(dialog.showModal).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Schools' }));
    expect(screen.getByLabelText(/Per class/)).toHaveValue('200');
  });
});
