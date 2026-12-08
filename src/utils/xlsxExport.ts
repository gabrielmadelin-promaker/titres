export type LigneExport = Record<string, string | number>;

/** Construit un classeur .xlsx à partir de lignes objet (clé = en-tête de colonne) et déclenche son téléchargement. */
export async function exporterXlsx(nomFichier: string, nomFeuille: string, lignes: LigneExport[]): Promise<void> {
  // Chargée à la demande : évite d'alourdir le bundle initial (déjà fait pour l'import xlsx).
  const { utils, writeFile } = await import("xlsx");
  const feuille = utils.json_to_sheet(lignes);
  const classeur = utils.book_new();
  utils.book_append_sheet(classeur, feuille, nomFeuille.slice(0, 31));
  writeFile(classeur, nomFichier);
}

/** Comme exporterXlsx, mais plusieurs feuilles dans un même classeur (ex. « Sociétés » + « Totaux »). */
export async function exporterXlsxMultiFeuilles(
  nomFichier: string,
  feuilles: { nom: string; lignes: LigneExport[] }[],
): Promise<void> {
  const { utils, writeFile } = await import("xlsx");
  const classeur = utils.book_new();
  for (const { nom, lignes } of feuilles) {
    const feuille = utils.json_to_sheet(lignes);
    utils.book_append_sheet(classeur, feuille, nom.slice(0, 31));
  }
  writeFile(classeur, nomFichier);
}

// Modèle d'import : juste la ligne d'en-têtes (pas de ligne d'exemple, pour
// ne pas laisser croire qu'il faut la conserver ou la remplacer) — les noms
// de colonnes doivent rester synchronisés avec les alias reconnus par
// l'import correspondant (ImportSocietes.tsx/ImportTransactions.tsx).
export async function exporterModeleXlsx(nomFichier: string, nomFeuille: string, colonnes: string[]): Promise<void> {
  const { utils, writeFile } = await import("xlsx");
  const feuille = utils.aoa_to_sheet([colonnes]);
  const classeur = utils.book_new();
  utils.book_append_sheet(classeur, feuille, nomFeuille.slice(0, 31));
  writeFile(classeur, nomFichier);
}
