import { useState } from "react";
import type { Compte, Societe, Transaction } from "../../types";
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

interface Props {
  societes: Societe[];
  /** Pour générer un numéro de compte automatique (voir générerNumero) si un nouveau compte doit être créé. */
  comptes: Compte[];
  onImport: (
    transactions: Omit<Transaction, "id">[],
  ) => Promise<{ ajoutees: number; erreurs: string[] }>;
}

// Doit rester synchronisé avec les colonnes lues dans handleFile ci-dessous.
const COLONNES_MODELE = [
  "Acheteur",
  "Cible",
  "Nombre d'actions",
  "Date",
  "Catégorie",
  "Vendeur",
  "Nombre de droits de vote théorique",
  "Nombre de droits de vote exerçable",
  "Prix de l'action",
  "Devise",
  "Numéro compte acheteur",
  "Numéro compte vendeur",
];

interface GroupeTransaction {
  acheteurId: string | null;
  acheteurNomExterne: string | null;
  cibleId: string;
  date: string;
  vendeurId: string | null;
  vendeurNomExterne: string | null;
  /** Champs partagés (Prix/Devise/droits de vote) lus sur cette première ligne du groupe. */
  premiere: RowObject;
  lignesBrutes: { ligne: RowObject; numeroLigne: number }[];
}

/**
 * Bouton d'import en masse de transactions depuis un fichier .xlsx — une
 * transaction par couple (Acheteur, Cible, Date, Vendeur), avec autant de
 * lignes que de lignes du fichier partageant ce couple (une Catégorie par
 * ligne, comme une transaction saisie à la main peut porter sur plusieurs
 * Catégories à la fois). Prix de l'action est lu par ligne/Catégorie ;
 * Devise/droits de vote restent partagés pour toute la transaction, lus
 * sur la première ligne du groupe. Plusieurs lignes du fichier qui, au
 * sein d'un même groupe, partagent la même Catégorie sont elles-mêmes
 * fusionnées en une seule (nombre d'actions sommé) : un Compte est unique
 * par Catégorie.
 */
export function ImportTransactions({ societes, comptes, onImport }: Props) {
  const [enCours, setEnCours] = useState(false);
  const [resultat, setResultat] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<string[]>([]);

  function trouverSociete(nom: string): Societe | undefined {
    const cle = nom.trim().toLowerCase();
    return societes.find((s) => s.nom.trim().toLowerCase() === cle);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0];
    e.target.value = "";
    if (!fichier) return;

    setEnCours(true);
    setResultat(null);
    setErreurs([]);

    try {
      const lignesFichier = await lireFeuilleXlsx(fichier);
      const lignesErreurs: string[] = [];

      // Regroupe les lignes du fichier par (Acheteur, Cible, Date, Vendeur) :
      // une transaction par groupe, une Catégorie par ligne du groupe.
      const ordre: string[] = [];
      const groupes = new Map<string, GroupeTransaction>();

      lignesFichier.forEach((ligne, i) => {
        const numeroLigne = i + 2;
        const nomAcheteur = texteColonne(ligne, "acheteur", "société acheteuse", "societe acheteuse");
        const nomCible = texteColonne(ligne, "cible", "société cible", "societe cible");
        if (!nomAcheteur && !nomCible) return;

        if (!nomAcheteur) {
          lignesErreurs.push(`Ligne ${numeroLigne} : société acheteuse manquante.`);
          return;
        }
        const cible = trouverSociete(nomCible);
        if (!cible) {
          lignesErreurs.push(`Ligne ${numeroLigne} : société cible « ${nomCible} » introuvable — importez d'abord les sociétés.`);
          return;
        }
        // Une société acheteuse non trouvée dans la liste suivie est traitée
        // comme hors groupe (nom libre) plutôt que comme une erreur : le
        // groupe Bolloré achète et vend aussi à des tiers externes.
        const acheteur = trouverSociete(nomAcheteur);
        if (acheteur && acheteur.id === cible.id) {
          lignesErreurs.push(`Ligne ${numeroLigne} : acheteur et cible identiques (« ${nomAcheteur} »).`);
          return;
        }

        const dateBrute = valeurColonne(ligne, "date");
        const date = dateExcelVersIso(dateBrute);
        if (!date) {
          lignesErreurs.push(`Ligne ${numeroLigne} : date invalide (« ${String(dateBrute)} »).`);
          return;
        }

        // Même logique que pour l'acheteur : société vendeuse non trouvée
        // dans la liste suivie = hors groupe (nom libre), pas une erreur.
        const nomVendeur = texteColonne(ligne, "vendeur", "société vendeuse", "societe vendeuse");
        const vendeur = nomVendeur ? trouverSociete(nomVendeur) : undefined;

        const cle = [
          acheteur?.id ?? `ext:${nomAcheteur.trim().toLowerCase()}`,
          cible.id,
          date,
          vendeur?.id ?? (nomVendeur ? `ext:${nomVendeur.trim().toLowerCase()}` : ""),
        ].join("|");

        let groupe = groupes.get(cle);
        if (!groupe) {
          groupe = {
            acheteurId: acheteur?.id ?? null,
            acheteurNomExterne: acheteur ? null : nomAcheteur,
            cibleId: cible.id,
            date,
            vendeurId: vendeur?.id ?? null,
            vendeurNomExterne: nomVendeur && !vendeur ? nomVendeur : null,
            premiere: ligne,
            lignesBrutes: [],
          };
          groupes.set(cle, groupe);
          ordre.push(cle);
        }
        groupe.lignesBrutes.push({ ligne, numeroLigne });
      });

      // Le fichier importé ne porte pas de colonne "Numéro de compte" dédiée
      // à chaque éventuel nouveau Compte (requis à la création manuelle, voir
      // TransactionLignesEditor) : pour ne pas bloquer l'import en masse, on
      // génère ici le même numéro auto-incrémenté qu'avant que ce champ ne
      // devienne obligatoire côté saisie manuelle (le rang du compte parmi
      // ceux déjà existants pour ce détenteur et cette société) —
      // incrémenté localement (propre à cet import) pour rester correct même
      // si plusieurs lignes de CE fichier créent chacune un nouveau compte
      // pour le même détenteur/société.
      const rangsGeneres = new Map<string, number>();
      function genererNumero(detenteurId: string, societeId: string): string {
        const cle = `${detenteurId}|${societeId}`;
        const rang =
          rangsGeneres.get(cle) ??
          comptes.filter((c) => c.detenteurId === detenteurId && c.societeEmettriceId === societeId).length;
        rangsGeneres.set(cle, rang + 1);
        return String(rang + 1);
      }

      const valides: Omit<Transaction, "id">[] = [];
      for (const cle of ordre) {
        const groupe = groupes.get(cle)!;
        const { premiere } = groupe;

        // Fusionne les lignes du fichier qui, au sein de ce groupe, partagent
        // la même Catégorie (nombre d'actions sommé) : un Compte est unique
        // par Catégorie (voir ComptesService.ResoudreCompte), deux lignes
        // distinctes pour la même Catégorie créeraient sinon un doublon
        // refusé par le formulaire de saisie manuelle (voir
        // categorieDupliquee) et un numéro de compte auto-généré différent
        // pour chacune.
        const parCategorie = new Map<
          string,
          { categorie: string | null; nombreActions: number; prixAction: number | null; numeroCompteAcheteur: string; numeroCompteVendeur: string }
        >();
        for (const { ligne, numeroLigne } of groupe.lignesBrutes) {
          const nombreActions = nombreColonne(ligne, "nombre d'actions", "nombre actions");
          if (nombreActions === null || nombreActions === 0) {
            // Pas de conversion automatique depuis un ancien fichier en %
            // (pas de dénominateur fiable au moment de l'import) : message
            // explicite plutôt qu'un simple "champ manquant" si c'est le cas.
            const ancienCapital = valeurColonne(ligne, "capital", "pourcentage", "%", "pct");
            if (ancienCapital !== undefined && ancienCapital !== "") {
              lignesErreurs.push(
                `Ligne ${numeroLigne} : colonne « Capital (%) » détectée mais plus acceptée à l'import — renseignez « Nombre d'actions » (aucune conversion automatique possible sans le nombre total émis par la société cible).`,
              );
            } else {
              lignesErreurs.push(`Ligne ${numeroLigne} : nombre d'actions invalide ou manquant (requis, non nul).`);
            }
            continue;
          }

          // Numéro de compte (acheteur/vendeur) : colonnes facultatives,
          // prises en compte seulement si le détenteur correspondant est une
          // société suivie (sinon pas de compte du tout) — sans colonne ou
          // valeur vide, numéro auto-généré par genererNumero.
          const numeroFichierAcheteur = texteColonne(
            ligne,
            "numéro compte acheteur",
            "numero compte acheteur",
            "numéro de compte acheteur",
            "numero de compte acheteur",
          );
          if (numeroFichierAcheteur.length > LONGUEUR_MAX_NUMERO_COMPTE) {
            lignesErreurs.push(`Ligne ${numeroLigne} : numéro de compte acheteur trop long (${LONGUEUR_MAX_NUMERO_COMPTE} caractères max).`);
            continue;
          }
          const numeroFichierVendeur = texteColonne(
            ligne,
            "numéro compte vendeur",
            "numero compte vendeur",
            "numéro de compte vendeur",
            "numero de compte vendeur",
          );
          if (numeroFichierVendeur.length > LONGUEUR_MAX_NUMERO_COMPTE) {
            lignesErreurs.push(`Ligne ${numeroLigne} : numéro de compte vendeur trop long (${LONGUEUR_MAX_NUMERO_COMPTE} caractères max).`);
            continue;
          }

          const categorie = texteColonne(ligne, "catégorie", "categorie") || null;
          const prixAction = nombreColonne(ligne, "prix de l'action", "prix action", "prix");
          const cle = categorie ?? "";
          const existante = parCategorie.get(cle);
          if (existante) {
            existante.nombreActions += nombreActions;
            if (existante.prixAction === null && prixAction !== null) existante.prixAction = prixAction;
            if (!existante.numeroCompteAcheteur && numeroFichierAcheteur) existante.numeroCompteAcheteur = numeroFichierAcheteur;
            if (!existante.numeroCompteVendeur && numeroFichierVendeur) existante.numeroCompteVendeur = numeroFichierVendeur;
          } else {
            parCategorie.set(cle, { categorie, nombreActions, prixAction, numeroCompteAcheteur: numeroFichierAcheteur, numeroCompteVendeur: numeroFichierVendeur });
          }
        }

        const lignesTransaction: Transaction["lignes"] = [...parCategorie.values()].map((l) => ({
          id: "",
          categorie: l.categorie,
          nombreActions: l.nombreActions,
          prixAction: l.prixAction,
          compteAcheteurId: null,
          compteVendeurId: null,
          numeroCompteAcheteur: groupe.acheteurId ? l.numeroCompteAcheteur || genererNumero(groupe.acheteurId, groupe.cibleId) : null,
          numeroCompteVendeur: groupe.vendeurId ? l.numeroCompteVendeur || genererNumero(groupe.vendeurId, groupe.cibleId) : null,
          // Calculée côté API, jamais importée.
          plusValue: null,
        }));

        if (lignesTransaction.length === 0) {
          lignesErreurs.push(`« ${groupe.acheteurNomExterne ?? groupe.acheteurId} » / « ${groupe.date} » : aucune ligne valide, transaction ignorée.`);
          continue;
        }

        valides.push({
          acheteurId: groupe.acheteurId,
          acheteurNomExterne: groupe.acheteurNomExterne,
          cibleId: groupe.cibleId,
          date: groupe.date,
          nombreDroitVoteTheorique: nombreColonne(
            premiere,
            "nombre de droits de vote théorique",
            "nombre de droits de vote theorique",
            "nombre dv théorique",
            "nombre dv theorique",
          ),
          nombreDroitVoteExercable: nombreColonne(
            premiere,
            "nombre de droits de vote exerçable",
            "nombre de droits de vote exercable",
            "nombre dv exerçable",
            "nombre dv exercable",
          ),
          vendeurId: groupe.vendeurId,
          vendeurNomExterne: groupe.vendeurNomExterne,
          devise: texteColonne(premiere, "devise").trim().toUpperCase() || DEVISE_PAR_DEFAUT,
          lignes: lignesTransaction,
        });
      }

      if (valides.length === 0 && lignesErreurs.length === 0) {
        setErreurs(["Aucune colonne « Acheteur »/« Cible » reconnue, ou fichier vide."]);
        return;
      }

      const { ajoutees, erreurs: erreursImport } = await onImport(valides);
      setResultat(`${ajoutees} transaction(s) ajoutée(s).`);
      setErreurs([...lignesErreurs, ...erreursImport]);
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
          onClick={() => exporterModeleXlsx("modele-transactions.xlsx", "Transactions", COLONNES_MODELE)}
        >
          Télécharger le modèle
        </button>
      </div>
      <p className="import-hint">
        Colonnes : « Acheteur », « Cible », « Nombre d'actions » (non nul, négatif pour une vente), « Date »
        (requises) ; « Nombre de droits de vote théorique », « Nombre de droits de vote exerçable », « Catégorie »,
        « Vendeur », « Prix de l'action », « Devise », « Numéro compte acheteur », « Numéro compte vendeur »
        (facultatives, EUR par défaut) — ces deux derniers numéros ({LONGUEUR_MAX_NUMERO_COMPTE} caractères max) ne
        comptent que si un nouveau compte doit être créé pour l'acheteur/le vendeur, sinon généré automatiquement.
        Une transaction par couple Acheteur/Cible/Date/Vendeur : plusieurs lignes du fichier avec le même couple
        forment une seule transaction à plusieurs Catégories (Prix de l'action propre à chaque ligne ; Devise/droits
        de vote lus sur la première ligne du groupe). Au sein d'un même couple, les lignes partageant la même
        Catégorie sont fusionnées en une seule (nombre d'actions sommé).
        « Cible » doit être une société déjà importée ; « Acheteur »/« Vendeur » non reconnus sont importés tels
        quels comme sociétés hors groupe. Les pourcentages (anciens fichiers) ne sont plus acceptés à l'import : ils
        sont désormais calculés automatiquement à partir du nombre d'actions et du total émis par la société cible.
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
