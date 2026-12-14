import { Languages } from 'lucide-react';
import { LOCALES, useLocale, useT } from '@/lib/i18n';

/** The languages Atrium speaks, each named in itself, for pages outside the signed-in shell. */
export function LanguageSwitch({ className }: { className?: string }) {
  const { locale, setLocale } = useLocale();
  const t = useT();
  return (
    <div
      className={['muted flex items-center gap-2 text-xs', className].filter(Boolean).join(' ')}
      style={{ borderColor: 'var(--border)' }}
      role="group"
      aria-label={t.shell.language}
    >
      <Languages size={14} strokeWidth={1.75} aria-hidden="true" />
      {LOCALES.map((l, i) => (
        <span key={l.value} className="contents">
          {i > 0 && <span aria-hidden="true">·</span>}
          <button
            type="button"
            lang={l.intl}
            className="link"
            aria-pressed={l.value === locale}
            style={{ fontWeight: l.value === locale ? 600 : 400 }}
            onClick={() => setLocale(l.value)}
          >
            {l.label}
          </button>
        </span>
      ))}
    </div>
  );
}
