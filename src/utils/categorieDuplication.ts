/**
 * Première Catégorie utilisée plusieurs fois dans cette liste (une ligne de
 * transaction ou de Totaux par Catégorie), ou null si toutes sont distinctes
 * — comparaison insensible aux espaces de début/fin. Une Catégorie vide/non
 * précisée compte aussi : deux lignes "non catégorisé" pointent, elles
 * aussi, vers le même Compte (voir ComptesService.ResoudreCompte), donc vers
 * le même doublon à fusionner plutôt qu'à saisir séparément.
 */
export function categorieDupliquee(categories: (string | null | undefined)[]): string | null {
  const vues = new Set<string>();
  for (const brute of categories) {
    const cle = brute?.trim() ?? "";
    if (vues.has(cle)) return cle || "(non catégorisé)";
    vues.add(cle);
  }
  return null;
}
