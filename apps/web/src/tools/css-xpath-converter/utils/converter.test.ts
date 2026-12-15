import { describe, expect, it } from 'vitest';
import { cssToXpath, xpathToCss, type ConvertResult } from './converter';

/** 断言转换成功并返回带 result 的成功结果 */
function expectOk(r: ConvertResult): string {
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error('expected success');
  return r.result;
}

/** 断言转换失败 */
function expectFail(r: ConvertResult): void {
  expect(r.ok).toBe(false);
}

describe('cssToXpath', () => {
  it('转换标签、通配符与 ID', () => {
    expect(expectOk(cssToXpath('div'))).toBe('//div');
    expect(expectOk(cssToXpath('*'))).toBe('//*');
    expect(expectOk(cssToXpath('div#app'))).toBe("//div[@id='app']");
  });

  it('转换类选择器（含多类）', () => {
    expect(expectOk(cssToXpath('a.btn'))).toBe(
      "//a[contains(concat(' ', normalize-space(@class), ' '), ' btn ')]",
    );
    const multi = expectOk(cssToXpath('div.a.b'));
    expect(multi).toContain("' a '");
    expect(multi).toContain("' b '");
  });

  it('转换后代与子代组合器', () => {
    expect(expectOk(cssToXpath('div span'))).toBe('//div//span');
    expect(expectOk(cssToXpath('ul > li'))).toBe('//ul/li');
    expect(expectOk(cssToXpath('div#a.b .c > li'))).toBe(
      "//div[@id='a'][contains(concat(' ', normalize-space(@class), ' '), ' b ')]//" +
        "*[contains(concat(' ', normalize-space(@class), ' '), ' c ')]/li",
    );
  });

  it('转换属性选择器的全部运算符', () => {
    expect(expectOk(cssToXpath('[disabled]'))).toBe('//*[@disabled]');
    expect(expectOk(cssToXpath('input[type=text]'))).toBe("//input[@type='text']");
    expect(expectOk(cssToXpath('[title*=hello]'))).toBe("//*[contains(@title, 'hello')]");
    expect(expectOk(cssToXpath('[href^=https]'))).toBe("//*[starts-with(@href, 'https')]");
    expect(expectOk(cssToXpath('[src$=.png]'))).toContain('substring');
    expect(expectOk(cssToXpath('[lang|=en]'))).toContain("starts-with(@lang, 'en-')");
    expect(expectOk(cssToXpath('[class~=active]'))).toContain('normalize-space(@class)');
  });

  it('转换结构伪类', () => {
    expect(expectOk(cssToXpath('li:first-child'))).toBe('//li[position()=1]');
    expect(expectOk(cssToXpath('li:last-child'))).toBe('//li[position()=last()]');
    expect(expectOk(cssToXpath('li:nth-child(3)'))).toBe('//li[position()=3]');
    expect(expectOk(cssToXpath('tr:nth-child(odd)'))).toContain('mod 2');
  });

  it('对不支持的语法返回结构化错误而非错误结果', () => {
    expectFail(cssToXpath('a:hover'));
    expectFail(cssToXpath('p::before'));
    expectFail(cssToXpath('a, b'));
    expectFail(cssToXpath('div >> p'));
    expectFail(cssToXpath('[attr'));
    expectFail(cssToXpath(''));
    const r = cssToXpath('a:hover');
    if (!r.ok) expect(r.error).toContain('hover');
  });
});

describe('xpathToCss', () => {
  it('转换标签与路径轴', () => {
    expect(expectOk(xpathToCss('//div'))).toBe('div');
    expect(expectOk(xpathToCss('//ul/li'))).toBe('ul > li');
    expect(expectOk(xpathToCss('//div//span'))).toBe('div span');
  });

  it('转换 id、class 与属性谓词', () => {
    expect(expectOk(xpathToCss("//div[@id='app']"))).toBe('div#app');
    expect(
      expectOk(xpathToCss("//a[contains(concat(' ', normalize-space(@class), ' '), ' btn ')]")),
    ).toBe('a.btn');
    expect(expectOk(xpathToCss('//*[@disabled]'))).toBe('*[disabled]');
    expect(expectOk(xpathToCss("//input[@type='text']"))).toBe("input[type='text']");
    expect(expectOk(xpathToCss("//*[contains(@title, 'hello')]"))).toBe("*[title*='hello']");
    expect(expectOk(xpathToCss("//*[starts-with(@href, 'https')]"))).toBe("*[href^='https']");
  });

  it('转换 position 谓词为结构伪类', () => {
    expect(expectOk(xpathToCss('//li[position()=1]'))).toBe('li:first-child');
    expect(expectOk(xpathToCss('//li[position()=last()]'))).toBe('li:last-child');
    expect(expectOk(xpathToCss('//li[position()=3]'))).toBe('li:nth-child(3)');
  });

  it('round-trip：css -> xpath -> css 保留核心语义', () => {
    const x = cssToXpath('ul > li:first-child');
    expect(x.ok).toBe(true);
    if (x.ok) {
      expect(expectOk(xpathToCss(x.result))).toBe('ul > li:first-child');
    }
  });

  it('拒绝无法映射的 XPath 语法', () => {
    expectFail(xpathToCss('//text()'));
    expectFail(xpathToCss('//div/ancestor::a'));
    expectFail(xpathToCss('count(//li)'));
    expectFail(xpathToCss(''));
  });
});
