import type { Allergen, FoodCorrectionKind } from '@kajai/types'
import { allergenOptions } from '../components/foods/food-fields'
import {
  buildCorrection,
  draftValues,
  normalizeNutrition,
  nutrients,
  type Nutrient,
} from './correction-nutrition'

export { allergenOptions }
export type AllergenDraft = Record<keyof Allergen, '' | 'true' | 'false'>
export function normalizeAllergens(value: unknown): Partial<Allergen> {
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value))
    throw Error('Nem támogatott tárolt allergénadat; allergénjavítás nem küldhető be.')
  for (const [key, flag] of Object.entries(value)) {
    if (!allergenOptions.some((option) => option.key === key) || typeof flag !== 'boolean')
      throw Error(
        'Nem támogatott tárolt allergénmező; az adat nem értelmezhető allergénmentességként.',
      )
  }
  return value as Partial<Allergen>
}
export function allergenDraftValues(value: Partial<Allergen>): AllergenDraft {
  return Object.fromEntries(
    allergenOptions.map(({ key }) => [key, value[key] === undefined ? '' : String(value[key])]),
  ) as AllergenDraft
}
export function allergenDisplay(value: unknown, key: keyof Allergen): string {
  try {
    const data = normalizeAllergens(value)
    return data[key] === true
      ? 'Tartalmazza'
      : data[key] === false
        ? 'Nem tartalmazza'
        : 'Nincs adat'
  } catch {
    return 'Nem támogatott adat'
  }
}
export const kindLabels: Record<FoodCorrectionKind, string> = {
  NUTRITION: 'Tápérték',
  ALLERGEN: 'Allergén',
  COMBINED: 'Tápérték + allergén',
}
export function correctionKind(row: {
  kind?: FoodCorrectionKind
  originalNutrition: unknown
  proposedNutrition: unknown
  proposedAllergens?: unknown
}): FoodCorrectionKind {
  if (row.kind) return row.kind
  if (row.proposedAllergens == null) return 'NUTRITION'
  const sorted = (value: unknown): unknown =>
    value && typeof value === 'object'
      ? Array.isArray(value)
        ? value.map(sorted)
        : Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v]) => [k, sorted(v)]),
          )
      : value
  return JSON.stringify(sorted(row.originalNutrition)) ===
    JSON.stringify(sorted(row.proposedNutrition))
    ? 'ALLERGEN'
    : 'COMBINED'
}

export function buildFoodCorrection(
  rawNutrition: unknown,
  draft: Record<Nutrient, string>,
  rawAllergens: unknown,
  allergens: AllergenDraft,
  reason: string,
) {
  if (!reason.trim() || reason.trim().length > 1000)
    throw Error('Az indoklás 1–1000 karakter legyen.')
  let base: Record<string, unknown> = {},
    nutritionError = ''
  try {
    base = normalizeNutrition(rawNutrition)
  } catch (e) {
    nutritionError = (e as Error).message
  }
  const changedNutrition = nutrients.some((key) => {
    const text = draft[key].trim()
    return (text === '' ? null : Number(text.replace(',', '.'))) !== (base[key] ?? null)
  })
  if (changedNutrition && nutritionError) throw Error(nutritionError)
  const nutrition = changedNutrition ? buildCorrection(base, draft, reason) : undefined
  let allergenBase: Partial<Allergen> = {},
    allergenError = ''
  try {
    allergenBase = normalizeAllergens(rawAllergens)
  } catch (e) {
    allergenError = (e as Error).message
  }
  const patch: Partial<Allergen> = {}
  for (const { key } of allergenOptions) {
    const text = allergens[key]
    if (text !== '' && text !== 'true' && text !== 'false')
      throw Error('Az allergénjavaslat csak true vagy false lehet.')
    if (text === '') {
      if (allergenBase[key] !== undefined)
        throw Error('Meglévő allergénadat nem törölhető; válassz konkrét értéket.')
    } else if ((text === 'true') !== allergenBase[key]) patch[key] = text === 'true'
  }
  if (Object.keys(patch).length && allergenError) throw Error(allergenError)
  const allergenChange = Object.keys(patch).length
    ? { patch, full: { ...allergenBase, ...patch } }
    : undefined
  if (!nutrition && !allergenChange)
    throw Error('Legalább egy tápértéket vagy allergénadatot változtass meg.')
  return { nutrition, allergens: allergenChange, reason: reason.trim() }
}

export function emptyNutritionDraft(value: unknown) {
  try {
    return draftValues(normalizeNutrition(value))
  } catch {
    return draftValues({})
  }
}
