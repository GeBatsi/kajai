'use client'
import { useEffect, useRef, useState } from 'react'
import { Badge } from '@kajai/ui'
import {
  allergenOptions,
  allergenDisplay,
  correctionKind,
  kindLabels,
} from '@/lib/correction-allergens'
import type { Correction, Detail } from '@/lib/nutrition-corrections-api'
import { Comparison } from './comparison'

export function KindBadge({ row }: { row: Correction }) {
  return <Badge variant="outline">{kindLabels[correctionKind(row)]}</Badge>
}

export function CorrectionComparison({
  row,
  current,
  currentState,
}: {
  row: Correction
  current?: Detail['currentFood']
  currentState?: 'loading' | 'unverified'
}) {
  const kind = correctionKind(row)
  return (
    <div className="min-w-0 space-y-6">
      {kind !== 'ALLERGEN' && (
        <section aria-label="Tápértékek összehasonlítása" className="min-w-0 space-y-3">
          <h2 className="font-heading text-xl">Tápértékek</h2>
          <Comparison
            original={row.originalNutrition}
            proposed={row.proposedNutrition}
            current={current === undefined ? undefined : (current?.nutrition ?? null)}
            currentState={currentState}
          />
        </section>
      )}
      {kind !== 'NUTRITION' && (
        <section aria-label="Allergének összehasonlítása" className="min-w-0 space-y-3">
          <h2 className="font-heading text-xl">Allergének</h2>
          <AllergenComparison
            original={row.originalAllergens}
            proposed={row.proposedAllergens}
            current={current === undefined ? undefined : (current?.allergens ?? null)}
            currentState={currentState}
          />
        </section>
      )}
    </div>
  )
}

export function AllergenComparison({
  original,
  proposed,
  current,
  currentState,
}: {
  original: unknown
  proposed: unknown
  current?: unknown
  currentState?: 'loading' | 'unverified'
}) {
  const region = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useEffect(() => {
    const element = region.current
    if (!element) return
    const measure = () =>
      setOverflow(window.innerWidth < 768 && element.scrollWidth > element.clientWidth + 1)
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    const table = element.querySelector('table')
    if (table) observer?.observe(table)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [original, proposed, current, currentState])
  return (
    <div className="min-w-0">
      <p className="mb-3 text-sm text-muted-foreground">
        A „Nincs adat” nem jelent allergénmentességet.
      </p>
      {overflow && (
        <p className="mb-2 text-sm text-muted-foreground md:hidden">
          Húzd oldalra a további adatok megtekintéséhez.
        </p>
      )}
      <div
        ref={region}
        tabIndex={0}
        role="region"
        aria-label="Allergének, vízszintesen görgethető összehasonlítás"
        className="overflow-x-auto rounded-md border border-border"
      >
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Allergénadatok összehasonlítása</caption>
          <thead className="bg-muted">
            <tr>
              <th className="p-3">Allergén</th>
              <th className="p-3">{current === undefined ? 'Jelenlegi' : 'Beküldéskori'}</th>
              <th className="p-3">Javasolt</th>
              {current !== undefined && <th className="p-3">Jelenlegi</th>}
            </tr>
          </thead>
          <tbody>
            {allergenOptions.map(({ key, label }) => {
              const before = allergenDisplay(original, key),
                after = allergenDisplay(proposed, key)
              const changed = before !== after
              return (
                <tr
                  key={key}
                  className={
                    changed
                      ? 'border-t border-border bg-accent/50 font-medium'
                      : 'border-t border-border'
                  }
                >
                  <th scope="row" className="p-3">
                    {label}
                    {changed && <span className="block text-xs text-primary">Módosítva</span>}
                  </th>
                  <td className="p-3">{before}</td>
                  <td className="p-3">{after}</td>
                  {current !== undefined && (
                    <td className="p-3">
                      {currentState
                        ? currentState === 'loading'
                          ? 'Frissítés…'
                          : 'Nem ellenőrzött'
                        : allergenDisplay(current, key)}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
