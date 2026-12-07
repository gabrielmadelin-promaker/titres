import type { LigneTransaction, Transaction } from "../types";
import { categorieDupliquee } from "./categorieDuplication";
import { DEVISE_PAR_DEFAUT } from "./devises";

/** Représentation "brute" (chaînes de formulaire) d'une ligne (Catégorie, nombre d'actions, Comptes). */
export interface LigneChamps {
  categorie: string;
  nombreActions: string;
  /** Compte de l'acheteur concerné, facultatif ("" = non renseigné, généré automatiquement). */
  compteAcheteurId: string;
  /** Compte du vendeur concerné, facultatif ("" = non renseigné, généré automatiquement). */
  compteVendeurId: string;
  /** Numéro à donner au compte acheteur s'il doit être créé (ignoré si compteAcheteurId est renseigné) — vide = numéro auto-généré habituel. */
  numeroCompteAcheteur: string;
  /** Numéro à donner au compte vendeur s'il doit être créé (ignoré si compteVendeurId est renseigné) — vide = numéro auto-généré habituel. */
  numeroCompteVendeur: string;
  /** Prix unitaire de l'action pour cette Catégorie (devise : voir TransactionChamps.devise, partagée). */
  prixAction: string;
}

/** Représentation "brute" (chaînes de formulaire) des champs d'une transaction, partagée entre l'ajout et la modification. */
export interface TransactionChamps {
  /** true = société hors groupe (nom libre dans acheteurNomExterne), false = société suivie (liste acheteurId). */
  acheteurExterne: boolean;
  acheteurId: string;
  acheteurNomExterne: string;
  cibleId: string;
  /** true = vendeur hors groupe (nom libre dans vendeurNomExterne), false = liste vendeurId (peut rester vide = non renseigné). */
  vendeurExterne: boolean;
  vendeurId: string;
  vendeurNomExterne: string;
  /** true = pas de vendeur par choix explicite (émission initiale), plutôt que simplement pas encore renseigné —
   * purement indicatif côté formulaire : un vendeur vide est de toute façon accepté tel quel par l'API. */
  vendeurNA: boolean;
  date: string;
  /** Mouvements d'actions, par Catégorie (au moins une ligne). */
  lignes: LigneChamps[];
  nombreDroitVoteTheorique: string;
  nombreDroitVoteExercable: string;
  /** Devise du prix de l'action de chaque ligne (code ISO 4217, ex. EUR, USD) — une seule pour toute la transaction. */
  devise: string;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function ligneVide(): LigneChamps {
  return {
    categorie: "",
    nombreActions: "",
    compteAcheteurId: "",
    compteVendeurId: "",
    numeroCompteAcheteur: "",
    numeroCompteVendeur: "",
    prixAction: "",
  };
}

/** Formulaire vierge, prêt pour l'ajout d'une nouvelle transaction (date du jour, une ligne vide). */
export function champsVides(): TransactionChamps {
  return {
    acheteurExterne: false,
    acheteurId: "",
    acheteurNomExterne: "",
    cibleId: "",
    vendeurExterne: false,
    vendeurId: "",
    vendeurNomExterne: "",
    vendeurNA: false,
    date: today(),
    lignes: [ligneVide()],
    nombreDroitVoteTheorique: "",
    nombreDroitVoteExercable: "",
    devise: DEVISE_PAR_DEFAUT,
  };
}

/** Pré-remplit le formulaire à partir d'une transaction existante (édition). */
export function champsDepuisTransaction(t: Transaction): TransactionChamps {
  return {
    acheteurExterne: t.acheteurId === null,
    acheteurId: t.acheteurId ?? "",
    acheteurNomExterne: t.acheteurNomExterne ?? "",
    cibleId: t.cibleId,
    vendeurExterne: Boolean(t.vendeurNomExterne),
    vendeurId: t.vendeurId ?? "",
    vendeurNomExterne: t.vendeurNomExterne ?? "",
    vendeurNA: !t.vendeurId && !t.vendeurNomExterne,
    date: t.date,
    lignes:
      t.lignes.length > 0
        ? t.lignes.map((l) => ({
            categorie: l.categorie ?? "",
            nombreActions: l.nombreActions.toString(),
            compteAcheteurId: l.compteAcheteurId ?? "",
            compteVendeurId: l.compteVendeurId ?? "",
            numeroCompteAcheteur: "",
            numeroCompteVendeur: "",
            prixAction: l.prixAction?.toString() ?? "",
          }))
        : [ligneVide()],
    nombreDroitVoteTheorique: t.nombreDroitVoteTheorique?.toString() ?? "",
    nombreDroitVoteExercable: t.nombreDroitVoteExercable?.toString() ?? "",
    devise: t.devise,
  };
}

/** Valide un champ nombre de droits de vote optionnel : vide accepté, sinon un nombre valide, non nul. */
function nombreOptionnelValide(brut: string): boolean {
  if (!brut) return true;
  const v = Number(brut);
  return !Number.isNaN(v) && v !== 0;
}

/** Valide le formulaire ; renvoie le message d'erreur à afficher, ou null si tout est correct. */
export function validerChamps(c: TransactionChamps): string | null {
  if (c.acheteurExterne ? !c.acheteurNomExterne.trim() : !c.acheteurId) {
    return "Renseignez la société acheteuse (dans la liste, ou son nom si elle est hors groupe).";
  }
  if (!c.cibleId) return "Sélectionnez une société cible.";
  if (!c.acheteurExterne && c.acheteurId === c.cibleId) {
    return "La société acheteuse doit être différente de la société cible.";
  }
  if (c.vendeurExterne && !c.vendeurNomExterne.trim()) {
    return "Renseignez le nom de la société vendeuse, ou décochez « Hors groupe » si elle n'est pas connue.";
  }
  if (c.lignes.length === 0) return "Au moins une ligne (Catégorie, nombre d'actions) est requise.";
  const doublon = categorieDupliquee(c.lignes.map((l) => l.categorie));
  if (doublon) {
    return `Catégorie « ${doublon} » utilisée sur plusieurs lignes — fusionnez-les en une seule (un Compte est unique par Catégorie).`;
  }
  for (const ligne of c.lignes) {
    const nombreActions = Number(ligne.nombreActions);
    if (!ligne.nombreActions || Number.isNaN(nombreActions) || nombreActions === 0) {
      return "Le nombre d'actions de chaque ligne est requis, et ne peut pas être nul (négatif pour une vente).";
    }
    if (ligne.prixAction && Number(ligne.prixAction) < 0) {
      return "Le prix de l'action de chaque ligne ne peut pas être négatif.";
    }
  }
  if (!nombreOptionnelValide(c.nombreDroitVoteTheorique)) {
    return "Le nombre de droits de vote théorique doit être un nombre non nul.";
  }
  if (!nombreOptionnelValide(c.nombreDroitVoteExercable)) {
    return "Le nombre de droits de vote exerçable doit être un nombre non nul.";
  }
  if (!c.date) return "Renseignez une date.";
  return null;
}

/** À n'appeler qu'après validerChamps() : suppose les champs valides. */
export function champsVersTransaction(c: TransactionChamps): Omit<Transaction, "id"> {
  return {
    acheteurId: c.acheteurExterne ? null : c.acheteurId,
    acheteurNomExterne: c.acheteurExterne ? c.acheteurNomExterne.trim() : null,
    cibleId: c.cibleId,
    date: c.date,
    nombreDroitVoteTheorique: c.nombreDroitVoteTheorique ? Number(c.nombreDroitVoteTheorique) : null,
    nombreDroitVoteExercable: c.nombreDroitVoteExercable ? Number(c.nombreDroitVoteExercable) : null,
    vendeurId: c.vendeurExterne ? null : c.vendeurId || null,
    vendeurNomExterne: c.vendeurExterne ? c.vendeurNomExterne.trim() : null,
    devise: c.devise,
    lignes: c.lignes.map(
      (l): LigneTransaction => ({
        // Id/plusValue : calculés côté API, jamais saisis — valeurs ignorées
        // par le serveur à l'écriture, remplacées par la vraie réponse.
        id: "",
        categorie: l.categorie.trim() || null,
        nombreActions: Number(l.nombreActions),
        prixAction: l.prixAction ? Number(l.prixAction) : null,
        compteAcheteurId: l.compteAcheteurId || null,
        compteVendeurId: l.compteVendeurId || null,
        numeroCompteAcheteur: l.compteAcheteurId ? null : l.numeroCompteAcheteur.trim() || null,
        numeroCompteVendeur: l.compteVendeurId ? null : l.numeroCompteVendeur.trim() || null,
        plusValue: null,
      }),
    ),
  };
}
