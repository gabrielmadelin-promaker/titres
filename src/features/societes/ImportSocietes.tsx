import { useState } from "react";
import type { HistoriqueTotalSociete, LigneActionsParType, Societe } from "../../types";
import { LONGUEUR_MAX_NUMERO_COMPTE } from "../../utils/constantes";
import { DEVISE_PAR_DEFAUT } from "../../utils/devises";
import { exporterModeleXlsx } from "../../utils/xlsxExport";
import {
  dateExcelVersIso,
  lireFeuilleXlsx,
  nombreColonne,
  texteColonne,
  valeurColonne,
  type RowObject,
} from "../../utils/xlsxImport";

/** Une société à créer, avec au plus une ligne de totaux attachée (voir groupement par Nom dans handleFile). */
export interface CandidatSociete {
  societe: Omit<Societe, "id">;
  totaux: Omit<HistoriqueTotalSociete, "id" | "societeId"> | null;
}

interface Props {
  societes: Societe[];
  onImport: (candidats: CandidatSociete[]) => Promise<{ ajoutees: number; erreurs: string[] }>;
}

// Doit rester synchronisé avec les colonnes lues dans handleFile ci-dessous.
const COLONNES_MODELE = [
  "Nom",
  "ISIN",
  "Code mnémonique",
  "Pays",
  "Siège social",
  "SIREN",
  "LEI",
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
 * Bouton d'import en masse de sociétés depuis un fichier .xlsx — une société
 * par Nom, avec au plus une ligne de totaux attachée (une date d'effet) :
 * plusieurs lignes du fichier pour le même Nom sont regroupées en une seule
 * société, chacune contribuant une Catégorie à ses totaux (identité de la
 * société et champs de la ligne de totaux hors Catégorie lus sur la
 * première ligne du groupe, voir ImportHistoriqueTotal pour le même
 * principe).
 */
export function ImportSocietes({ societes, onImport }: Props) {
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
      const existants = new Set(societes.map((s) => s.nom.trim().toLowerCase()));
      const ignorees: string[] = [];
      const ignoreesVues = new Set<string>();

      // Regroupe les lignes du fichier par Nom (une société = un groupe,
      // potentiellement plusieurs lignes si plusieurs Catégories de totaux).
      const ordre: string[] = [];
      const groupes = new Map<string, { nom: string; premiere: RowObject; lignesCategorie: RowObject[] }>();
      lignesFichier.forEach((ligne, i) => {
        const nom = texteColonne(ligne, "nom", "société", "societe");
        if (!nom) return;
        const cle = nom.toLowerCase();
        if (existants.has(cle)) {
          if (!ignoreesVues.has(cle)) {
            ignoreesVues.add(cle);
            ignorees.push(`Ligne ${i + 2} : « ${nom} » déjà présente, ignorée.`);
          }
          return;
        }
        let groupe = groupes.get(cle);
        if (!groupe) {
          groupe = { nom, premiere: ligne, lignesCategorie: [] };
          groupes.set(cle, groupe);
          ordre.push(cle);
        }
        groupe.lignesCategorie.push(ligne);
      });

      const candidats: CandidatSociete[] = ordre.map((cle) => {
        const { nom, premiere, lignesCategorie } = groupes.get(cle)!;
        const societe: Omit<Societe, "id"> = {
          nom,
          isin: texteColonne(premiere, "isin", "code isin") || null,
          codeMnemonique: texteColonne(premiere, "code mnémonique", "code mnemonique") || null,
          pays: texteColonne(premiere, "pays") || null,
          siegeSocial: texteColonne(premiere, "siège social", "siege social") || null,
          siren: texteColonne(premiere, "siren") || null,
          lei: texteColonne(premiere, "lei") || null,
        };

        const dateEffet = dateExcelVersIso(valeurColonne(premiere, "date d'effet", "date effet", "date"));
        if (!dateEffet) return { societe, totaux: null };

        // Société jamais vue auparavant (sinon ignorée plus haut) : aucun
        // Compte ne peut déjà exister pour elle, le rang auto-généré part
        // donc toujours de 1 (même logique que ImportHistoriqueTotal, mais
        // sans avoir besoin de connaître les Comptes existants ici).
        let rangGenere = 0;
        const actionsParType: LigneActionsParType[] = [];
        for (const ligne of lignesCategorie) {
          const quantite = nombreColonne(ligne, "quantité", "quantite", "nombre d'actions", "nombre actions");
          if (quantite === null || quantite === 0) continue;
          const numero = texteColonne(ligne, "numéro de compte", "numero de compte", "numéro", "numero");
          if (numero.length > LONGUEUR_MAX_NUMERO_COMPTE) {
            ignorees.push(
              `« ${nom} » : numéro de compte trop long (${LONGUEUR_MAX_NUMERO_COMPTE} caractères max), totaux non importés.`,
            );
            return { societe, totaux: null };
          }
          rangGenere += 1;
          actionsParType.push({
            type: texteColonne(ligne, "catégorie", "categorie") || null,
            quantite,
            valeurNominale: nombreColonne(ligne, "valeur nominale"),
            numero: numero || String(rangGenere),
          });
        }
        if (actionsParType.length === 0) return { societe, totaux: null };

        return {
          societe,
          totaux: {
            dateEffet,
            devise: texteColonne(premiere, "devise").trim().toUpperCase() || DEVISE_PAR_DEFAUT,
            actionsParType,
            nombreTotalDroitVoteTheorique: nombreColonne(
              premiere,
              "nombre de droits de vote théorique",
              "nombre de droits de vote theorique",
              "nombre dv théorique",
              "nombre dv theorique",
            ),
            nombreTotalDroitVoteExercable: nombreColonne(
              premiere,
              "nombre de droits de vote exerçable",
              "nombre de droits de vote exercable",
              "nombre dv exerçable",
              "nombre dv exercable",
            ),
          },
        };
      });

      if (candidats.length === 0 && ignorees.length === 0) {
        setErreurs(["Aucune colonne « Nom » reconnue, ou fichier vide."]);
        return;
      }

      const { ajoutees, erreurs: erreursImport } = await onImport(candidats);
      setResultat(`${ajoutees} société(s) ajoutée(s).`);
      setErreurs([...ignorees, ...erreursImport]);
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
          onClick={() => exporterModeleXlsx("modele-societes.xlsx", "Sociétés", COLONNES_MODELE)}
        >
          Télécharger le modèle
        </button>
      </div>
      <p className="import-hint">
        Colonnes : « Nom » (requise), « ISIN », « Code mnémonique », « Pays », « Siège social », « SIREN », « LEI »
        (facultatives, une société = un Nom). Totaux facultatifs, au plus une ligne de totaux par société (« Date
        d'effet », « Devise », « Nombre de droits de vote théorique », « Nombre de droits de vote exerçable », lues
        sur la première ligne de la société) : plusieurs lignes avec le même Nom pour ventiler les totaux par
        Catégorie (« Catégorie », « Quantité », « Valeur nominale », « Numéro de compte »).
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
