import type { HistoriqueTotalSociete, LigneActionsParType, TypeTitre } from "../types";
import type { LigneExport } from "./xlsxExport";

// Même exclusion que le total utilisé comme dénominateur du % Capital (voir
// utils/participations.ts) — dupliquée ici car ce calcul ne dépend que de
// LigneActionsParType, pas d'une Transaction entière.
function totalActions(lignes: LigneActionsParType[], types: TypeTitre[]): number {
  const rentreDansCapital = new Map(types.map((t) => [t.nom, t.rentreDansCapital]));
  return lignes.reduce((s, l) => s + (rentreDansCapital.get(l.type ?? "") === false ? 0 : l.quantite), 0);
}

/**
 * Une ligne d'export xlsx pour une ligne d'historique de Totaux — partagée
 * entre l'export propre à HistoriqueTotauxPanel et l'export Sociétés (qui
 * embarque les totaux de toutes les sociétés affichées, voir
 * SocietesTable.exporter). `nomSociete` à null omet la colonne « Société »
 * (vue déjà verrouillée sur une seule société).
 */
export function ligneExportTotal(h: HistoriqueTotalSociete, types: TypeTitre[], nomSociete: string | null): LigneExport {
  return {
    ...(nomSociete !== null ? { Société: nomSociete } : {}),
    "Date d'effet": h.dateEffet,
    Devise: h.devise,
    "Nombre total d'actions": totalActions(h.actionsParType, types) || "",
    "Détail par Catégorie": h.actionsParType.map((l) => `${l.type ?? "(non précisé)"} : ${l.quantite}`).join(", "),
    "Valeur nominale par Catégorie": h.actionsParType
      .filter((l) => l.valeurNominale !== null)
      .map((l) => `${l.type ?? "(non précisé)"} : ${l.valeurNominale}`)
      .join(", "),
    "Nombre total de droits de vote théorique": h.nombreTotalDroitVoteTheorique ?? "",
    "Nombre total de droits de vote exerçable": h.nombreTotalDroitVoteExercable ?? "",
  };
}
