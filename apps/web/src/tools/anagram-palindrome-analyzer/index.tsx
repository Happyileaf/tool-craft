'use client';

import { useMemo, useState } from 'react';
import { Alert, Card, Empty, Input, Radio, Switch, Table, Tag } from 'antd';

import {
  DEFAULT_BAG_INPUT,
  DEFAULT_CANDIDATE_INPUT,
  DEFAULT_PALINDROME_INPUT,
  DEFAULT_WORDS_INPUT,
  PALINDROME_MODE_LABELS,
  PalindromeModeEnum,
  WILDCARD_CHAR,
} from './constants';
import styles from './index.module.css';
import {
  analyzeBagMatch,
  canBeRearrangedToPalindrome,
  groupAnagrams,
  isSentencePalindrome,
  isWordPalindrome,
  minInsertionsToPalindrome,
} from './utils/analyzer';

function AnagramPalindromeAnalyzer() {
  const [wordsInput, setWordsInput] = useState(DEFAULT_WORDS_INPUT);
  const [wildcardEnabled, setWildcardEnabled] = useState(false);
  const [bagInput, setBagInput] = useState(DEFAULT_BAG_INPUT);
  const [candidateInput, setCandidateInput] = useState(DEFAULT_CANDIDATE_INPUT);
  const [palindromeMode, setPalindromeMode] = useState<PalindromeModeEnum>(
    PalindromeModeEnum.WORD,
  );
  const [palindromeInput, setPalindromeInput] = useState(DEFAULT_PALINDROME_INPUT);

  const anagramResult = useMemo(() => groupAnagrams(wordsInput), [wordsInput]);

  const bagMatch = useMemo(
    () => (wildcardEnabled ? analyzeBagMatch(bagInput, candidateInput) : null),
    [wildcardEnabled, bagInput, candidateInput],
  );

  const palindromeVerdict = useMemo(() => {
    const trimmed = palindromeInput.trim();
    if (trimmed === '') {
      return null;
    }
    return palindromeMode === PalindromeModeEnum.WORD
      ? isWordPalindrome(palindromeInput)
      : isSentencePalindrome(palindromeInput);
  }, [palindromeInput, palindromeMode]);

  const rearrangeVerdict = useMemo(
    () => (palindromeInput.trim() === '' ? null : canBeRearrangedToPalindrome(palindromeInput)),
    [palindromeInput],
  );

  const insertions = useMemo(
    () => (palindromeInput.trim() === '' ? null : minInsertionsToPalindrome(palindromeInput)),
    [palindromeInput],
  );

  const groupColumns = [
    { title: '变位词签名（排序字母）', dataIndex: 'signature', key: 'signature' },
    {
      title: '组内单词',
      dataIndex: 'words',
      key: 'words',
      render: (words: string[]) => (
        <span className={styles.wordTags}>
          {words.map((word) => (
            <Tag key={word} color="blue">
              {word}
            </Tag>
          ))}
        </span>
      ),
    },
    { title: '词数', dataIndex: 'count', key: 'count', width: 90 },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon

        message="签名 = 单词转小写并仅保留 a-z 后字母排序，签名相同即互为变位词；全部分析在浏览器本地完成，无网络请求。"
      />

      <Card title="变位词（Anagram）分析">
        <div className={styles.row}>
          <span className={styles.label}>输入一组英文单词（换行、逗号或空白分隔）</span>
        </div>
        <Input.TextArea
          value={wordsInput}
          onChange={(event) => setWordsInput(event.target.value)}
          rows={5}
          placeholder="例如：listen silent enlist"
          aria-label="变位词单词输入"
        />

        {anagramResult.groups.length === 0 && anagramResult.singles.length === 0 ? (
          <Empty
            style={{ marginTop: 16 }}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="暂无有效单词，请输入至少一个英文单词"
          />
        ) : (
          <>
            <Table
              style={{ marginTop: 16 }}
              rowKey="signature"
              columns={groupColumns}
              dataSource={anagramResult.groups}
              pagination={false}
              size="middle"
              locale={{ emptyText: '没有找到互为变位词的单词组' }}
            />
            <div className={styles.sectionTitle} style={{ marginTop: 16 }}>
              无变位词单词（{anagramResult.singles.length}）
            </div>
            {anagramResult.singles.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="所有单词都找到了变位词伙伴"
              />
            ) : (
              <div className={styles.wordTags}>
                {anagramResult.singles.map((word) => (
                  <Tag key={word}>{word}</Tag>
                ))}
              </div>
            )}
          </>
        )}

        <div className={styles.row} style={{ marginTop: 16 }}>
          <span className={styles.label}>通配匹配模式</span>
          <Switch checked={wildcardEnabled} onChange={setWildcardEnabled} />
          <span className={styles.label}>
            开启后用字母袋判断候选词可否组成，{WILDCARD_CHAR} 代表任意一个字母
          </span>
        </div>

        {wildcardEnabled ? (
          <>
            <div className={styles.row} style={{ marginTop: 12 }}>
              <Input
                className={styles.mono}
                value={bagInput}
                onChange={(event) => setBagInput(event.target.value)}
                addonBefore="字母袋"
                placeholder="例如 list??"
                aria-label="字母袋输入"
                style={{ maxWidth: 260 }}
              />
              <Input
                value={candidateInput}
                onChange={(event) => setCandidateInput(event.target.value)}
                addonBefore="候选词"
                placeholder="例如 listen"
                aria-label="候选词输入"
                style={{ maxWidth: 260 }}
              />
            </div>
            {bagMatch && (
              bagMatch.canForm ? (
                <Alert
                  style={{ marginTop: 16 }}
                  type="success"
                  showIcon
                  message={`可以组成：候选词 ${bagMatch.candidateLength} 个字母中，${bagMatch.wildcardUsed} 个由通配符补足（共 ${bagMatch.wildcardCount} 个通配）`}
                />
              ) : (
                <Alert
                  style={{ marginTop: 16 }}
                  type="error"
                  showIcon
                  message={`无法组成：${bagMatch.reason}`}
                />
              )
            )}
          </>
        ) : null}
      </Card>

      <Card title="回文（Palindrome）分析">
        <Radio.Group
          value={palindromeMode}
          onChange={(event) => setPalindromeMode(event.target.value as PalindromeModeEnum)}
          optionType="button"
          buttonStyle="solid"
          options={[
            {
              label: PALINDROME_MODE_LABELS[PalindromeModeEnum.WORD],
              value: PalindromeModeEnum.WORD,
            },
            {
              label: PALINDROME_MODE_LABELS[PalindromeModeEnum.SENTENCE],
              value: PalindromeModeEnum.SENTENCE,
            },
          ]}
        />
        <Input.TextArea
          style={{ marginTop: 16 }}
          value={palindromeInput}
          onChange={(event) => setPalindromeInput(event.target.value)}
          rows={3}
          placeholder="输入单词或整句，例如 A man, a plan, a canal: Panama"
          aria-label="回文输入"
        />

        {palindromeVerdict === null ? (
          <Alert
            style={{ marginTop: 16 }}
            type="error"
            showIcon
            message="请输入待检测内容，空输入无法判断回文"
          />
        ) : (
          <>
            <div className={styles.result} style={{ marginTop: 16 }}>
              <span
                className={`${styles.resultValue} ${
                  palindromeVerdict ? styles.matchTrue : styles.matchFalse
                }`}
              >
                {palindromeVerdict ? 'true' : 'false'}
              </span>
              <span className={styles.resultSuffix}>
                {palindromeMode === PalindromeModeEnum.WORD
                  ? '单词级回文（忽略大小写，反转后等于自身）'
                  : '句子级回文（忽略大小写、标点与空白）'}
              </span>
            </div>
            <div className={styles.row} style={{ marginTop: 12 }}>
              <span className={styles.label}>能否重排为回文：</span>
              <Tag color={rearrangeVerdict ? 'green' : 'red'}>
                {rearrangeVerdict ? '可以' : '不可以'}
              </Tag>
              <span className={styles.label}>最少插入次数：</span>
              <Tag color="blue" className={styles.mono}>
                {insertions}
              </Tag>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

export default AnagramPalindromeAnalyzer;
