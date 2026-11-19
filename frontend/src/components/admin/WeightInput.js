import React, { useEffect, useState } from 'react';
import { Input } from '../ui';

// Commits on blur or Enter; reverts out-of-range values instead of saving them.
export function WeightInput({ value, onCommit, label, onInvalid, disabled, max = 100 }) {
  const [draft, setDraft] = useState(String(value ?? 0));

  useEffect(() => {
    setDraft(String(value ?? 0));
  }, [value]);

  const commit = () => {
    const next = parseFloat(draft);
    if (!Number.isFinite(next) || next < 0 || next > max) {
      setDraft(String(value ?? 0));
      onInvalid?.(`Enter a weight between 0 and ${max}.`);
      return;
    }
    const rounded = Math.round(next * 100) / 100;
    if (rounded !== Number(value)) onCommit(rounded);
    else setDraft(String(value ?? 0));
  };

  return (
    <Input
      type="number"
      inputMode="decimal"
      min="0"
      max={max}
      step="0.01"
      suffix="%"
      className="adm-weight-input"
      value={draft}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          setDraft(String(value ?? 0));
        }
      }}
    />
  );
}
