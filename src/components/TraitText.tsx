import React, { useEffect, useMemo, useRef, useState } from 'react';

interface TraitTextProps {
  text: string;
  extraNote?: string;
  className?: string;
  style?: React.CSSProperties;
}

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function splitTraitText(raw: string): { base: string; notes: string[] } {
  const notes: string[] = [];
  const cleaned = raw
    .replace(/\s*\(([^)]+)\)/g, (_m, inner: string) => {
      for (const part of inner.split(/[;•]/)) {
        const trimmed = part.trim();
        if (trimmed) notes.push(capitalizeFirst(trimmed));
      }
      return '';
    })
    .replace(/\s*\[([^\]]+)\]/g, (_m, inner: string) => {
      for (const part of inner.split(/[;•]/)) {
        const trimmed = part.trim();
        if (trimmed) notes.push(capitalizeFirst(trimmed));
      }
      return '';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    base: cleaned || raw,
    notes,
  };
}

export const TraitText: React.FC<TraitTextProps> = ({
  text,
  extraNote,
  className,
  style,
}) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  const updatePopoverSide = () => {
    if (!wrapRef.current || typeof window === 'undefined') return;
    const rect = wrapRef.current.getBoundingClientRect();
    setAlignRight(rect.left > window.innerWidth * 0.55);
  };

  const { base, allNotes } = useMemo(() => {
    const parsed = splitTraitText(text);
    const list = [...parsed.notes];
    if (extraNote?.trim()) {
      list.push(extraNote.trim());
    }
    return { base: parsed.base, allNotes: list };
  }, [text, extraNote]);

  useEffect(() => {
    if (!open && !pinned) return;

    const handleDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPinned(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, pinned]);

  if (allNotes.length === 0) {
    return (
      <span className={className} style={style}>
        {base}
      </span>
    );
  }

  return (
    <span className={`trait-hint-wrap ${className ?? ''}`.trim()} style={style}>
      <span>{base}</span>
      <span
        ref={wrapRef}
        style={{ position: 'relative', display: 'inline-flex', verticalAlign: 'middle', marginLeft: 5 }}
        onMouseEnter={() => {
          updatePopoverSide();
          setOpen(true);
        }}
        onMouseLeave={() => {
          if (!pinned) setOpen(false);
        }}
      >
        <button
          type="button"
          className="trait-hint-btn"
          style={{ marginLeft: 0 }}
          aria-label="Показать пояснение"
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            updatePopoverSide();
            setPinned((prev) => {
              const next = !prev;
              setOpen(next);
              return next;
            });
          }}
        >
          !
        </button>
        {open && (
          <span
            className="trait-hint-popover"
            style={alignRight ? { left: 'auto', right: 0 } : { left: 0, right: 'auto' }}
            role="tooltip"
            onClick={(e) => e.stopPropagation()}
          >
            {allNotes.map((note, idx) => (
              <div
                key={idx}
                style={{
                  marginTop: idx > 0 ? 4 : 0,
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 6,
                  fontSize: 12,
                  lineHeight: 1.35,
                }}
              >
                <span style={{ color: 'var(--amber)', fontWeight: 700 }}>•</span>
                <span>{note}</span>
              </div>
            ))}
          </span>
        )}
      </span>
    </span>
  );
};
