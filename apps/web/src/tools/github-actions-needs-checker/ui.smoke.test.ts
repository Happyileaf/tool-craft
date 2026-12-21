import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GithubActionsNeedsChecker from './index';

describe('GithubActionsNeedsChecker UI smoke', () => {
  it('renders the sample graph, export controls and classifications', () => {
    const html = renderToStaticMarkup(React.createElement(GithubActionsNeedsChecker));
    expect(html).toContain('release-pipeline-demo');
    expect(html).toContain('拓扑层级与顺序');
    expect(html).toContain('导出 JSON');
    expect(html).toContain('导出 CSV');
    expect(html).toContain('入口、汇聚与孤立 Job');
  });

  it('renders parser errors without a topology panel', () => {
    const html = renderToStaticMarkup(
      React.createElement(GithubActionsNeedsChecker, { defaultInput: 'jobs: [\n' }),
    );
    expect(html).toContain('暂时无法构建依赖图');
    expect(html).toContain('YAML 语法错误');
    expect(html).not.toContain('拓扑层级与顺序');
  });
});
