import { Fragment, useMemo, useState } from "react";
import type { Compte, Societe } from "../../types";
import { LONGUEUR_MAX_NUMERO_COMPTE } from "../../utils/constantes";
import { basculerTri, comparerValeurs, flecheTri, type EtatTri } from "../../utils/tri";

interface Props {
  societes: Societe[];
  comptes: Compte[];
  onUpdate: (id: string, numero: string) => void;
  onDelete: (id: string) => void;
}

type Colonne = "detenteur" | "societe" | "type" | "nom" | "numero";

interface LigneEditionProps {
  compte: Compte;
  nomDetenteur: string;
  nomSocieteEmettrice: string;
  onSave: (numero: string) => void;
  onCancel: () => void;
}

/**
 * Détenteur/Société émettrice/Catégorie définissent de façon permanente ce
 * que représente un Compte (voir le commentaire sur le record Compte côté
 * backend) : seul son Numéro reste modifiable ici, le Nom étant alors
 * entièrement recalculé côté serveur à partir des valeurs existantes.
 */
function LigneEdition({ compte, nomDetenteur, nomSocieteEmettrice, onSave, onCancel }: LigneEditionProps) {
  const [numero, setNumero] = useState(compte.numero ?? "");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!numero.trim()) return;
    onSave(numero.trim());
  }

  return (
    <form className="form edit-row-form" onSubmit={handleSubmit}>
      <p className="form-field-na">
        Détenteur : <strong>{nomDetenteur}</strong> · Société émettrice : <strong>{nomSocieteEmettrice}</strong> ·
        Catégorie : <strong>{compte.type ?? "Non catégorisé"}</strong>
        <br />
        Fixés à la création, non modifiables ici — seul le numéro peut être changé.
      </p>
      <div className="form-field">
        <label htmlFor={`compte-edit-${compte.id}-numero`}>Numéro</label>
        <input
          id={`compte-edit-${compte.id}-numero`}
          type="text"
          maxLength={LONGUEUR_MAX_NUMERO_COMPTE}
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          required
        />
      </div>
      <div className="edit-row-actions">
        <button type="button" className="btn btn-secondary btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small">
          Enregistrer
        </button>
      </div>
    </form>
  );
}

/**
 * Consultation et gestion des Comptes : jamais créés à la main (voir
 * ResoudreCompte côté backend — trouvés ou créés automatiquement lors
 * d'une transaction, ou de la ventilation par Catégorie des totaux d'une
 * société), seul leur numéro reste modifiable ici (supprimables sinon).
 */
export function ComptesPanel({ societes, comptes, onUpdate, onDelete }: Props) {
  const [tri, setTri] = useState<EtatTri<Colonne>>({ colonne: "detenteur", sens: "asc" });
  const [ligneEditee, setLigneEditee] = useState<string | null>(null);
  const [filtreDetenteur, setFiltreDetenteur] = useState("");
  const [filtreSocieteEmettriceId, setFiltreSocieteEmettriceId] = useState("");
  const [filtreType, setFiltreType] = useState("");
  const [filtreNom, setFiltreNom] = useState("");
  const [filtreNumero, setFiltreNumero] = useState("");

  const societesTriees = useMemo(() => [...societes].sort((a, b) => a.nom.localeCompare(b.nom, "fr")), [societes]);
  const nomParId = useMemo(() => new Map(societes.map((s) => [s.id, s.nom])), [societes]);
  const nomDetenteur = (c: Compte) => (c.detenteurId ? (nomParId.get(c.detenteurId) ?? "(supprimée)") : (c.detenteurNomExterne ?? ""));
  const nomSocieteEmettrice = (c: Compte) => (c.societeEmettriceId ? (nomParId.get(c.societeEmettriceId) ?? "(supprimée)") : "—");
  const contient = (texte: string, recherche: string) => texte.toLowerCase().includes(recherche.trim().toLowerCase());

  const filtrees = useMemo(
    () =>
      comptes.filter(
        (c) =>
          (!filtreDetenteur || contient(nomDetenteur(c), filtreDetenteur)) &&
          (!filtreSocieteEmettriceId || c.societeEmettriceId === filtreSocieteEmettriceId) &&
          (!filtreType || contient(c.type ?? "", filtreType)) &&
          (!filtreNom || contient(c.nom, filtreNom)) &&
          (!filtreNumero || contient(c.numero ?? "", filtreNumero)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [comptes, filtreDetenteur, filtreSocieteEmettriceId, filtreType, filtreNom, filtreNumero, nomParId],
  );

  const triees = useMemo(() => {
    const facteur = tri.sens === "asc" ? 1 : -1;
    const cle = (c: Compte): string | number => {
      switch (tri.colonne) {
        case "detenteur":
          return nomDetenteur(c);
        case "societe":
          return nomSocieteEmettrice(c);
        case "type":
          return c.type ?? "";
        case "nom":
          return c.nom;
        case "numero":
          return c.numero ?? "";
      }
    };
    return [...filtrees].sort((a, b) => facteur * comparerValeurs(cle(a), cle(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtrees, tri, nomParId]);

  if (comptes.length === 0) {
    return (
      <p className="empty">
        Aucun compte pour le moment — ils sont créés automatiquement à la saisie d'une transaction ou des totaux d'une
        société.
      </p>
    );
  }

  return (
    <div>
      <div className="table-toolbar">
        <div className="table-filters">
          <div className="form-field">
            <label htmlFor="comptes-filtre-detenteur">Détenteur</label>
            <input
              id="comptes-filtre-detenteur"
              type="text"
              value={filtreDetenteur}
              onChange={(e) => setFiltreDetenteur(e.target.value)}
              placeholder="Rechercher..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="comptes-filtre-societe">Société émettrice</label>
            <select
              id="comptes-filtre-societe"
              value={filtreSocieteEmettriceId}
              onChange={(e) => setFiltreSocieteEmettriceId(e.target.value)}
            >
              <option value="">Toutes</option>
              {societesTriees.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="comptes-filtre-type">Catégorie</label>
            <input
              id="comptes-filtre-type"
              type="text"
              value={filtreType}
              onChange={(e) => setFiltreType(e.target.value)}
              placeholder="Rechercher..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="comptes-filtre-nom">Nom du compte</label>
            <input
              id="comptes-filtre-nom"
              type="text"
              value={filtreNom}
              onChange={(e) => setFiltreNom(e.target.value)}
              placeholder="Rechercher..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="comptes-filtre-numero">Numéro</label>
            <input
              id="comptes-filtre-numero"
              type="text"
              value={filtreNumero}
              onChange={(e) => setFiltreNumero(e.target.value)}
              placeholder="Rechercher..."
            />
          </div>
        </div>
      </div>

      {triees.length === 0 ? (
        <p className="empty">Aucun compte ne correspond à ce filtre.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th className="th-tri" onClick={() => setTri(basculerTri(tri, "detenteur"))}>
                  Détenteur{flecheTri(tri, "detenteur")}
                </th>
                <th className="th-tri" onClick={() => setTri(basculerTri(tri, "societe"))}>
                  Société émettrice{flecheTri(tri, "societe")}
                </th>
                <th className="th-tri" onClick={() => setTri(basculerTri(tri, "type"))}>
                  Catégorie{flecheTri(tri, "type")}
                </th>
                <th className="th-tri" onClick={() => setTri(basculerTri(tri, "nom"))}>
                  Nom du compte{flecheTri(tri, "nom")}
                </th>
                <th className="th-tri" onClick={() => setTri(basculerTri(tri, "numero"))}>
                  Numéro{flecheTri(tri, "numero")}
                </th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {triees.map((c) => (
                <Fragment key={c.id}>
                  <tr>
                    <td>
                      {nomDetenteur(c)}
                      {c.detenteurId === null && (
                        <>
                          {" "}
                          <span className="badge">hors groupe</span>
                        </>
                      )}
                    </td>
                    <td>{nomSocieteEmettrice(c)}</td>
                    <td>{c.type ?? "—"}</td>
                    <td>{c.nom}</td>
                    <td>{c.numero ?? "—"}</td>
                    <td className="actions">
                      <div className="actions-groupe">
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          onClick={() => setLigneEditee(ligneEditee === c.id ? null : c.id)}
                        >
                          Modifier
                        </button>
                        <button type="button" className="btn btn-danger btn-small" onClick={() => onDelete(c.id)}>
                          Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                  {ligneEditee === c.id && (
                    <tr>
                      <td colSpan={6}>
                        <LigneEdition
                          compte={c}
                          nomDetenteur={nomDetenteur(c)}
                          nomSocieteEmettrice={nomSocieteEmettrice(c)}
                          onCancel={() => setLigneEditee(null)}
                          onSave={(numero) => {
                            onUpdate(c.id, numero);
                            setLigneEditee(null);
                          }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
