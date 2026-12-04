import { useState } from "react";
import type { Societe } from "../../types";
import { exporterModeleXlsx } from "../../utils/xlsxExport";
import { lireFeuilleXlsx, texteColonne } from "../../utils/xlsxImport";

interface Props {
  societes: Societe[];
  onImport: (societes: Omit<Societe, "id">[]) => Promise<{ ajoutees: number; erreurs: string[] }>;
}

// Doit rester synchronisé avec les colonnes lues dans handleFile ci-dessous.
const COLONNES_MODELE = ["Nom", "ISIN", "Code mnémonique", "Pays", "Siège social", "SIREN", "LEI"];

/** Bouton d'import en masse de sociétés depuis un fichier .xlsx. */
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
      const lignes = await lireFeuilleXlsx(fichier);
      const existants = new Set(societes.map((s) => s.nom.trim().toLowerCase()));
      const vus = new Set<string>();
      const aAjouter: Omit<Societe, "id">[] = [];
      const ignorees: string[] = [];

      lignes.forEach((ligne, i) => {
        const nom = texteColonne(ligne, "nom", "société", "societe");
        if (!nom) return;
        const cle = nom.toLowerCase();
        if (existants.has(cle) || vus.has(cle)) {
          ignorees.push(`Ligne ${i + 2} : « ${nom} » déjà présente, ignorée.`);
          return;
        }
        vus.add(cle);
        aAjouter.push({
          nom,
          isin: texteColonne(ligne, "isin", "code isin") || null,
          codeMnemonique: texteColonne(ligne, "code mnémonique", "code mnemonique") || null,
          pays: texteColonne(ligne, "pays") || null,
          siegeSocial: texteColonne(ligne, "siège social", "siege social") || null,
          siren: texteColonne(ligne, "siren") || null,
          lei: texteColonne(ligne, "lei") || null,
        });
      });

      if (aAjouter.length === 0 && ignorees.length === 0) {
        setErreurs(["Aucune colonne « Nom » reconnue, ou fichier vide."]);
        return;
      }

      const { ajoutees, erreurs: erreursImport } = await onImport(aAjouter);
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
        (toutes facultatives). La valeur nominale par Catégorie et les totaux émis (actions, droits de vote) se
        renseignent dans l'onglet Totaux, par date d'effet.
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
