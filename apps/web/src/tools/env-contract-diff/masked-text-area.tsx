'use client';

import React from 'react';
import { Input } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import { maskEnvValues, mergeMaskedEdit } from './masking';

interface MaskedTextAreaProps {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder: string;
}

/** 显示值与原文等长遮蔽；粘贴时按当前选区直接合并原始剪贴板文本。 */
export default function MaskedTextArea({
  value,
  onChange,
  ariaLabel,
  placeholder,
}: MaskedTextAreaProps) {
  const inputRef = React.useRef<TextAreaRef>(null);
  const displayValue = maskEnvValues(value);

  const restoreDisplayValue = () => {
    const textArea = inputRef.current?.resizableTextArea?.textArea;
    if (textArea) textArea.value = displayValue;
  };

  return (
    <Input.TextArea
      ref={inputRef}
      value={displayValue}
      aria-label={ariaLabel}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      autoSize={{ minRows: 10, maxRows: 20 }}
      onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => {
        const merged = mergeMaskedEdit(value, event.target.value);
        if (merged === null) {
          restoreDisplayValue();
          return;
        }
        onChange(merged);
      }}
      onPaste={(event: React.ClipboardEvent<HTMLTextAreaElement>) => {
        event.preventDefault();
        const textArea = event.currentTarget;
        const start = textArea.selectionStart;
        const end = textArea.selectionEnd;
        const pasted = event.clipboardData.getData('text');
        onChange(value.slice(0, start) + pasted + value.slice(end));
      }}
    />
  );
}
