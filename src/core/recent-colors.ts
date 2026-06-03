/**
 * Insère une couleur en tête de la liste des récents : déduplique (la couleur
 * remonte en tête si déjà présente) et plafonne à `max`. Ne mute pas l'entrée.
 */
export function pushRecentColor(list: readonly string[], color: string, max: number): string[] {
  const next = [color, ...list.filter(c => c !== color)]
  return next.slice(0, Math.max(0, max))
}
