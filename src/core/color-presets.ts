/** Palette de base partagée par le ruban de couleur et le sélecteur de couleur. */
export const BASE_COLORS: string[] = ['#000000', '#ef4444', '#3b82f6', '#22c55e', '#eab308']

/** Vrai si la couleur fait partie de la palette de base (insensible à la casse). */
export function isBaseColor(color: string): boolean {
  const c = color.toLowerCase()
  return BASE_COLORS.includes(c) || BASE_COLORS.includes(color)
}
