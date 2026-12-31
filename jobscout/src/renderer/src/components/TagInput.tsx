import { useId, useState } from 'react';

interface Props {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  hint?: string;
  inputId?: string;
}

/** A list of short terms. Enter adds one; each has its own remove button. */
export function TagInput({ label, values, onChange, hint, inputId }: Props) {
  const [text, setText] = useState('');
  const ownId = useId();
  const id = inputId ?? ownId;

  const add = () => {
    const known = new Set(values.map((v) => v.toLowerCase()));
    // Locations contain commas, so only new lines and semicolons separate terms.
    const fresh = text
      .split(/[;\n]/)
      .map((t) => t.trim().slice(0, 100))
      .filter((t) => t && !known.has(t.toLowerCase()));
    if (fresh.length > 0) onChange([...values, ...fresh].slice(0, 50));
    setText('');
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {values.length > 0 && (
        <ul className="tags">
          {values.map((value) => (
            <li key={value}>
              {value}
              <button
                aria-label={`Remove ${value}`}
                onClick={() => onChange(values.filter((v) => v !== value))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="addrow">
        <input
          id={id}
          value={text}
          placeholder="Type and press Enter"
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
        />
      </div>
      {hint && (
        <p className="note" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
