import { describe, it, expect } from 'vitest';
import { cssToXPath, xPathToCss, type ConvertResult } from './converter';

/**
 * 断言转换成功并返回输出文本，同时完成联合类型收窄
 *
 * @param result - 转换结果
 * @returns 成功时的输出表达式
 */
function okOutput(result: ConvertResult): string {
  expect(result.ok).toBe(true);
  return result.ok ? result.output : '';
}

describe('cssToXPath CSS 转 XPath', () => {
  it('标签、id 与 class', () => {
    expect(okOutput(cssToXPath('div'))).toBe('//div');
    expect(okOutput(cssToXPath('div#main'))).toBe("//div[@id='main']");
    expect(okOutput(cssToXPath('span.item'))).toBe(
      "//span[contains(concat(' ',normalize-space(@class),' '),' item ')]",
    );
  });

  it('多 class 用 and 连接', () => {
    const output = okOutput(cssToXPath('div.a.b'));
    expect(output).toContain("' a '");
    expect(output).toContain("' b '");
    expect(output).toContain(' and ');
  });

  it('子代与后代组合器', () => {
    expect(okOutput(cssToXPath('div.container > p#main'))).toBe(
      "//div[contains(concat(' ',normalize-space(@class),' '),' container ')]/p[@id='main']",
    );
    expect(okOutput(cssToXPath('ul li a'))).toBe('//ul//li//a');
  });

  it('属性选择器各操作符', () => {
    expect(okOutput(cssToXPath('[href]'))).toBe('//*[@href]');
    expect(okOutput(cssToXPath("a[href='/x']"))).toBe("//a[@href='/x']");
    expect(okOutput(cssToXPath("a[href*='login']"))).toBe(
      "//a[contains(@href,'login')]",
    );
    expect(okOutput(cssToXPath("a[href^='https']"))).toBe(
      "//a[starts-with(@href,'https')]",
    );
    expect(okOutput(cssToXPath("img[src$='.png']"))).toContain('substring(');
  });

  it('结构伪类', () => {
    expect(okOutput(cssToXPath('li:first-child'))).toBe('//li[position()=1]');
    expect(okOutput(cssToXPath('li:last-child'))).toBe('//li[position()=last()]');
    expect(okOutput(cssToXPath('tr:nth-child(2)'))).toBe('//tr[position()=2]');
  });

  it('组合复杂用例', () => {
    expect(okOutput(cssToXPath("a[href*='login']:first-child"))).toBe(
      "//a[contains(@href,'login') and position()=1]",
    );
  });

  it('不支持的语法返回明确原因', () => {
    expect(cssToXPath('a:hover').ok).toBe(false);
    expect(cssToXPath('p ~ div').ok).toBe(false);
    expect(cssToXPath('p + div').ok).toBe(false);
    expect(cssToXPath('p::before').ok).toBe(false);
    expect(cssToXPath('').ok).toBe(false);
  });
});

describe('xPathToCss XPath 转 CSS', () => {
  it('标签与 id 层级', () => {
    expect(okOutput(xPathToCss("//div[@id='x']/span"))).toBe('div#x > span');
  });

  it('属性存在与等值', () => {
    expect(okOutput(xPathToCss('//a[@href]'))).toBe('a[href]');
    expect(okOutput(xPathToCss("//input[@type='text']"))).toBe(
      "input[type='text']",
    );
  });

  it('contains 与 starts-with 回转', () => {
    expect(okOutput(xPathToCss("//a[contains(@href,'login')]"))).toBe(
      "a[href*='login']",
    );
    expect(okOutput(xPathToCss("//a[starts-with(@href,'https')]"))).toBe(
      "a[href^='https']",
    );
  });

  it('class 与位置谓词', () => {
    expect(
      okOutput(
        xPathToCss(
          "//div[contains(concat(' ',normalize-space(@class),' '),' box ')]",
        ),
      ),
    ).toBe('div.box');
    expect(okOutput(xPathToCss('//li[position()=1]'))).toBe('li:first-child');
    expect(okOutput(xPathToCss('//li[position()=last()]'))).toBe('li:last-child');
    expect(okOutput(xPathToCss('//tr[position()=2]'))).toBe('tr:nth-child(2)');
  });

  it('不支持的 XPath 返回明确原因', () => {
    expect(xPathToCss('//ul/li/following-sibling::li').ok).toBe(false);
    expect(xPathToCss('//button/text()').ok).toBe(false);
    expect(xPathToCss('/html/body').ok).toBe(false);
    expect(xPathToCss('').ok).toBe(false);
  });
});

describe('双向往返', () => {
  it('CSS -> XPath -> CSS 语义保持', () => {
    const original = 'div.container > p#main';
    const xpath = cssToXPath(original);
    expect(xpath.ok).toBe(true);
    if (xpath.ok) {
      const back = xPathToCss(xpath.output);
      expect(back.ok).toBe(true);
      if (back.ok) {
        expect(back.output).toBe(original);
      }
    }
  });

  it('属性与伪类往返', () => {
    const original = "a[href*='login']:first-child";
    const xpath = cssToXPath(original);
    expect(xpath.ok).toBe(true);
    if (xpath.ok) {
      const back = xPathToCss(xpath.output);
      expect(back.ok).toBe(true);
      if (back.ok) {
        expect(back.output).toBe(original);
      }
    }
  });
});
