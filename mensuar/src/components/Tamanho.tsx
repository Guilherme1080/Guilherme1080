import { cx } from './ui'

/** Tamanho da peça: toque rápido na grade (P… G10, 37… 43) ou digite outro. */
export function SeletorTamanho({ valor, onChange, grade, id }: { valor: string; onChange: (v: string) => void; grade: string[]; id?: string }) {
  const v = valor.trim().toUpperCase()
  return (
    <div className="tam-sel">
      {grade.length > 0 && (
        <div className="tam-chips" role="group" aria-label="Tamanhos">
          {grade.map((t) => (
            <button key={t} type="button" className={cx('tam-chip', v === t && 'tam-chip-on')} onClick={() => onChange(v === t ? '' : t)}>{t}</button>
          ))}
        </div>
      )}
      <input id={id} value={valor} onChange={(e) => onChange(e.target.value.toUpperCase())} maxLength={10}
        placeholder={grade.length ? 'Outro tamanho' : 'Tamanho (opcional)'} aria-label="Tamanho" className="tam-input" />
    </div>
  )
}
