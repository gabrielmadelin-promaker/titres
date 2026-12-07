import { useState } from "react";
import type { Compte, HistoriqueTotalSociete, LigneActionsParType } from "../../types";
import { LONGUEUR_MAX_NUMERO_COMPTE } from "../../utils/constantes";
import { DEVISE_PAR_DEFAUT } from "../../utils/devises";
import { exporterModeleXlsx } from "../../utils/xlsxExport";
import { dateExcelVersIso, lireFeuilleXlsx, nombreColonne, texteColonne, valeurColonne } from "../../utils/xlsxImport";

interface Props {
  /** Toujours rendu pour une société déjà choisie : la société cible de la ligne importée (voir societeIdVerrouille sur HistoriqueTotauxPanel). */
  societeId: string;
  /** Pour générer un numéro de compte automatique (voir genererNumero) si un nouveau compte doit être créé. */
  comptes: Compte[];
  onImport: (ligne: Omit<HistoriqueTotalSociete, "id">) => Promise<boolean>;
}

// Doit rester synchronisé avec les colonnes lues dans handleFile ci-dessous.
const COLONNES_MODELE = [
  "Date d'effet",
  "Devise",
  "Nombre de droits de vote théorique",
  "Nombre de droits de vote exerçable",
  "Catégorie",
  "Quantité",
  "Valeur nominale",
  "Numéro de compte",
];

/**
 * Import d'une seule ligne de totaux (une société, une date d'effet) depuis
 * un fichier .xlsx — une ligne du fichier par Catégorie (contrairement aux
 * imports Sociétés/Transactions, qui ajoutent plusieurs lignes à la fois).
 * Date d'effet/Devise/droits de vote sont lus sur la première ligne du
 * fichier (une seule valeur par import), Catégorie/Quantité/Valeur
 * nominale/Numéro varient ligne à ligne.
 */
export function ImportHistoriqueTotal({ societeId, comptes, onImport }: Props) {
  const [enCours, setEnCours] = useState(false);
  const [resultat, setResultat] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<string[]>([]);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0];
    e.target.value = "";
    if (!fichier) return;

    setEnCours(true);
    setResultat(null);
    setErreurs([]);

    try {
      const lignesFichier = await lireFeuilleXlsx(fichier);
      if (lignesFichier.length === 0) {
        setErreurs(["Fichier vide."]);
        return;
      }

      const premiere = lignesFichier[0];
      const dateEffet = dateExcelVersIso(valeurColonne(premiere, "date d'effet", "date effet", "date"));
      if (!dateEffet) {
        setErreurs(["Date d'effet invalide ou manquante (colonne « Date d'effet », lue sur la première ligne)."]);
        return;
      }
      const devise = texteColonne(premiere, "devise").trim().toUpperCase() || DEVISE_PAR_DEFAUT;
      const nombreTotalDroitVoteTheorique = nombreColonne(
        premiere,
        "nombre de droits de vote théorique",
        "nombre de droits de vote theorique",
        "nombre dv théorique",
        "nombre dv theorique",
      );
      const nombreTotalDroitVoteExercable = nombreColonne(
        premiere,
        "nombre de droits de vote exerçable",
        "nombre de droits de vote exercable",
        "nombre dv exerçable",
        "nombre dv exercable",
      );

      // Même convention que ComptesService.ResoudreCompte (numéro auto-généré
      // si absent) : la société est sa propre détentrice pour ces Comptes
      // (voir ComptesService.AssurerComptesParType).
      let rangGenere = comptes.filter((c) => c.detenteurId === societeId && c.societeEmettriceId === societeId).length;
      function genererNumero(): string {
        rangGenere += 1;
        return String(rangGenere);
      }

      const lignesErreurs: string[] = [];
      // Fusionne les lignes du fichier qui partagent la même Catégorie
      // (quantités sommées) : un Compte est unique par Catégorie (voir
      // ComptesService.AssurerComptesParType), deux lignes distinctes pour la
      // même Catégorie créeraient sinon un doublon refusé par le formulaire
      // de saisie manuelle (voir categorieDupliquee).
      const parCategorie = new Map<string, { type: string | null; quantite: number; valeurNominale: number | null; numero: string }>();
      lignesFichier.forEach((ligne, i) => {
        const quantite = nombreColonne(ligne, "quantité", "quantite", "nombre d'actions", "nombre actions");
        if (quantite === null || quantite === 0) return;
        const numero = texteColonne(ligne, "numéro de compte", "numero de compte", "numéro", "numero");
        if (numero.length > LONGUEUR_MAX_NUMERO_COMPTE) {
          lignesErreurs.push(`Ligne ${i + 2} : numéro de compte trop long (${LONGUEUR_MAX_NUMERO_COMPTE} caractères max).`);
          return;
        }
        const type = texteColonne(ligne, "catégorie", "categorie") || null;
        const valeurNominale = nombreColonne(ligne, "valeur nominale");
        const cle = type ?? "";
        const existante = parCategorie.get(cle);
        if (existante) {
          existante.quantite += quantite;
          if (existante.valeurNominale === null && valeurNominale !== null) existante.valeurNominale = valeurNominale;
          if (!existante.numero && numero) existante.numero = numero;
        } else {
          parCategorie.set(cle, { type, quantite, valeurNominale, numero });
        }
      });

      const actionsParType: LigneActionsParType[] = [...parCategorie.values()].map((l) => ({
        type: l.type,
        quantite: l.quantite,
        valeurNominale: l.valeurNominale,
        numero: l.numero || genererNumero(),
      }));

      if (actionsParType.length === 0) {
        setErreurs(["Aucune ligne avec une quantité valide (colonne « Quantité », non nulle)."]);
        return;
      }

      const reussi = await onImport({
        societeId,
        dateEffet,
        devise,
        actionsParType,
        nombreTotalDroitVoteTheorique,
        nombreTotalDroitVoteExercable,
      });
      setResultat(reussi ? "Ligne de totaux importée." : null);
      setErreurs(lignesErreurs);
    } catch {
      setErreurs(["Impossible de lire ce fichier. Vérifiez qu'il s'agit bien d'un .xlsx valide."]);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="import-xlsx">
      <div className="import-actions">
        <label className="btn btn-secondary btn-small import-label">
          {enCours ? "Import en cours…" : "Importer depuis un fichier Excel (.xlsx)"}
          <input type="file" accept=".xlsx" onChange={handleFile} disabled={enCours} hidden />
        </label>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => exporterModeleXlsx("modele-totaux.xlsx", "Totaux", COLONNES_MODELE)}
        >
          Télécharger le modèle
        </button>
      </div>
      <p className="import-hint">
        Une seule ligne de totaux par import, pour la société déjà choisie ci-dessus : une ligne du fichier par
        Catégorie. « Date d'effet » (requise), « Devise », « Nombre de droits de vote théorique », « Nombre de
        droits de vote exerçable » (facultatives) sont lues sur la première ligne du fichier ; « Catégorie »,
        « Quantité » (requise, les lignes sans quantité sont ignorées), « Valeur nominale », « Numéro de compte »
        (facultatives) varient à chaque ligne. Plusieurs lignes du fichier avec la même Catégorie sont fusionnées en
        une seule (quantités sommées) : un Compte est unique par Catégorie.
      </p>
      {resultat && <p className="import-result">{resultat}</p>}
      {erreurs.length > 0 && (
        <ul className="import-errors">
          {erreurs.map((err, i) => (
            <li key={i}>{err}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
