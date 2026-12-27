import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { IucnTag } from '@/components/ui/IucnTag';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { MiniMap } from '@/components/ui/MiniMap';

describe('IucnTag', () => {
  it('显示中文标签和颜色', () => {
    render(<IucnTag code="EN" locale="zh" />);
    expect(screen.getByText('濒危')).toBeInTheDocument();
  });
  
  it('简洁模式显示代码', () => {
    render(<IucnTag code="EN" locale="zh" compact />);
    expect(screen.getByText('EN')).toBeInTheDocument();
  });
});

describe('Button', () => {
  it('渲染 primary 按钮', () => {
    render(<Button>点击</Button>);
    expect(screen.getByRole('button')).toHaveTextContent('点击');
  });
});

describe('Chip', () => {
  it('渲染激活状态', () => {
    render(<Chip active>测试</Chip>);
    expect(screen.getByText('测试')).toBeInTheDocument();
  });
});

describe('MiniMap', () => {
  it('渲染 SVG', () => {
    const { container } = render(<MiniMap hex="00000000000001c00080007fe24038000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000" />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
