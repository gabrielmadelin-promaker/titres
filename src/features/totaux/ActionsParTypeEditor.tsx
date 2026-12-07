import type { LigneActionsParType, TypeTitre } from "../../types";
import { categorieDupliquee } from "../../utils/categorieDuplication";
import { LONGUEUR_MAX_CATEGORIE, LONGUEUR_MAX_NUMERO_COMPTE } from "../../utils/constantes";

interface Props {
  lignes: LigneActionsParType[];
  onChange: (lignes: LigneActionsParType[]) => void;
  types: TypeTitre[];
  idPrefix: string;
}

/**
 * Éditeur du nombre d'actions d'une société ventilé par Type (ex. 10 de
 * Type A + 20 de Type B + 30 de Type C = 60 — voir HistoriqueTotalSociete
 * dans types.ts) : une ligne par Type, total calculé en lecture seule. Porte
 * aussi la Valeur nominale de chaque Catégorie (propre à la Catégorie, pas
 * à la société — sa devise est celle, unique, de toute la ligne de Totaux,
 * voir HistoriqueTotalSociete.devise), et un Numéro de compte facultatif :
 * la société est sa propre détentrice pour chaque Catégorie émise (voir
 * ComptesService.AssurerComptesParType), un Compte est donc assuré pour
 * chacune ; ce champ n'a d'effet que si ce Compte doit effectivement être
 * créé (ignoré s'il existe déjà), mais reste obligatoire sur chaque ligne
 * (le formulaire ne sait pas d'avance si le Compte existe déjà ou sera créé
 * — voir ComptesService.ResoudreCompte côté backend, qui refuse de toute
 * façon un numéro vide à la création). Partagé entre SocieteForm (totaux à
 * la création) et HistoriqueTotauxPanel (totaux par date d'effet).
 */
export function ActionsParTypeEditor({ lignes, onChange, types, idPrefix }: Props) {
  // Même exclusion que le total utilisé comme dénominateur du % Capital
  // (voir utils/participations.ts totalActions) : une Catégorie marquée
  // "ne rentre pas dans le capital" n'entre pas dans ce total non plus —
  // une Catégorie absente de `types` est comptée par défaut.
  const rentreDansCapital = new Map(types.map((t) => [t.nom, t.rentreDansCapital]));
  const total = lignes.reduce(
    (s, l) =>
      s + (rentreDansCapital.get(l.type ?? "") === false ? 0 : Number.isFinite(l.quantite) ? l.quantite : 0),
    0,
  );
  const doublon = categorieDupliquee(lignes.map((l) => l.type));

  function modifierLigne(index: number, champs: Partial<LigneActionsParType>) {
    onChange(lignes.map((l, i) => (i === index ? { ...l, ...champs } : l)));
  }

  function retirerLigne(index: number) {
    onChange(lignes.filter((_, i) => i !== index));
  }

  function ajouterLigne() {
    onChange([...lignes, { type: null, quantite: 0, valeurNominale: null, numero: null }]);
  }

  return (
    <div className="form-field actions-par-type">
      <label>Nombre d'actions, par Catégorie</label>
      {lignes.map((ligne, i) => (
        <div className="actions-par-type-ligne" key={i}>
          <input
            type="text"
            maxLength={LONGUEUR_MAX_CATEGORIE}
            list={`${idPrefix}-types-suggestions`}
            value={ligne.type ?? ""}
            onChange={(e) => modifierLigne(i, { type: e.target.value || null })}
            placeholder="Catégorie (ex : Action ordinaire)"
            aria-label={`Catégorie de la ligne ${i + 1}`}
          />
          <input
            type="number"
            step="0.01"
            min="0"
            value={Number.isFinite(ligne.quantite) && ligne.quantite !== 0 ? ligne.quantite : ""}
            onChange={(e) => modifierLigne(i, { quantite: e.target.value ? Number(e.target.value) : 0 })}
            placeholder="Nombre d'actions"
            aria-label={`Quantité de la ligne ${i + 1}`}
          />
          <input
            type="number"
            step="0.0001"
            min="0"
            value={ligne.valeurNominale ?? ""}
            onChange={(e) => modifierLigne(i, { valeurNominale: e.target.value ? Number(e.target.value) : null })}
            placeholder="Valeur nominale"
            aria-label={`Valeur nominale de la ligne ${i + 1}`}
          />
          <input
            type="text"
            maxLength={LONGUEUR_MAX_NUMERO_COMPTE}
            value={ligne.numero ?? ""}
            onChange={(e) => modifierLigne(i, { numero: e.target.value || null })}
            placeholder="Numéro de compte"
            aria-label={`Numéro de compte de la ligne ${i + 1}`}
            title="Numéro du Compte de la société émettrice pour cette Catégorie, s'il doit être créé (ignoré s'il existe déjà) — obligatoire."
            required
          />
          <button type="button" className="btn btn-secondary btn-small" onClick={() => retirerLigne(i)} aria-label="Retirer cette ligne">
            ×
          </button>
        </div>
      ))}
      <datalist id={`${idPrefix}-types-suggestions`}>
        {types.map((t) => (
          <option key={t.id} value={t.nom} />
        ))}
      </datalist>
      <button type="button" className="btn btn-secondary btn-small" onClick={ajouterLigne}>
        + Ajouter une ligne
      </button>
      {doublon && (
        <p className="form-error">
          Catégorie « {doublon} » utilisée sur plusieurs lignes — fusionnez-les en une seule (un Compte est unique par Catégorie).
        </p>
      )}
      <p className="actions-par-type-total">
        Total : <strong>{total}</strong>
      </p>
    </div>
  );
}
