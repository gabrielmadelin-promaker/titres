import { useEffect, useState } from "react";
import * as api from "./api/client";
import type { Utilisateur } from "./api/client";
import { SessionExpireeError } from "./api/auth";
import { effacerEnvironnement, lireEnvironnement, type Environnement } from "./api/environnement";
import { SelecteurEnvironnement } from "./features/auth/SelecteurEnvironnement";
import { ComptesPanel } from "./features/comptes/ComptesPanel";
import { ImportSocietes, type CandidatSociete } from "./features/societes/ImportSocietes";
import { ImportTransactions } from "./features/transactions/ImportTransactions";
import { LoginForm } from "./features/auth/LoginForm";
import { Modal } from "./components/Modal";
import { ParticipationsTable } from "./features/participations/ParticipationsTable";
import { PlusValuesPanel } from "./features/plusvalues/PlusValuesPanel";
import { SocieteForm } from "./features/societes/SocieteForm";
import { SocietesTable } from "./features/societes/SocietesTable";
import { TransactionForm } from "./features/transactions/TransactionForm";
import { TransactionsTable } from "./features/transactions/TransactionsTable";
import { TitresPanel } from "./features/titres/TitresPanel";
import { TypesPanel } from "./features/categories/TypesPanel";
import { UtilisateursPanel } from "./features/utilisateurs/UtilisateursPanel";
import { useSession } from "./hooks/useSession";
import { ROLE_DSI } from "./utils/roles";
import type { Compte, HistoriqueTotalSociete, Societe, Titre, Transaction, TypeTitre } from "./types";

const ONGLETS = [
  { id: "societes", label: "Sociétés" },
  { id: "transactions", label: "Transactions" },
  { id: "comptes", label: "Comptes" },
  { id: "participations", label: "Actionnariat" },
  { id: "administration", label: "Administration" },
] as const;

type OngletId = (typeof ONGLETS)[number]["id"];

// Sous-écrans de l'onglet Administration : paramétrage et consultation
// technique, par opposition aux écrans "métier" (Sociétés, Transactions,
// Comptes, Participations). "utilisateurs" reste filtré au rôle DSI (voir
// le filtre appliqué à l'affichage de SOUS_ONGLETS_ADMIN plus bas).
const SOUS_ONGLETS_ADMIN = [
  { id: "categories", label: "Catégories" },
  { id: "titres", label: "Compteur FIFO" },
  { id: "plusValues", label: "Plus-values" },
  { id: "utilisateurs", label: "Utilisateurs" },
] as const;

type SousOngletAdminId = (typeof SOUS_ONGLETS_ADMIN)[number]["id"];

function messageErreur(e: unknown): string {
  return e instanceof Error ? e.message : "Une erreur est survenue.";
}

function App() {
  const { utilisateurConnecte, setUtilisateurConnecte, verificationSession, seDeconnecterLocal, seDeconnecter } =
    useSession();

  const [environnement, setEnvironnement] = useState<Environnement | null>(lireEnvironnement);

  const [societes, setSocietes] = useState<Societe[]>([]);
  const [historiqueTotaux, setHistoriqueTotaux] = useState<HistoriqueTotalSociete[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [actions, setActions] = useState<Titre[]>([]);
  const [types, setTypes] = useState<TypeTitre[]>([]);
  const [comptes, setComptes] = useState<Compte[]>([]);
  const [utilisateurs, setUtilisateurs] = useState<Utilisateur[]>([]);
  const [onglet, setOnglet] = useState<OngletId>("societes");
  const [sousOngletAdmin, setSousOngletAdmin] = useState<SousOngletAdminId>("categories");
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modaleSocieteOuverte, setModaleSocieteOuverte] = useState(false);
  const [modaleTransactionOuverte, setModaleTransactionOuverte] = useState(false);

  // Centralise la réaction à une session expirée/invalide : partout ailleurs
  // dans ce composant, un catch(e) passe par ici plutôt que par un simple
  // setErreur, pour ramener l'utilisateur à l'écran de connexion au lieu de
  // simplement afficher un message d'erreur qu'il ne peut pas résoudre.
  function gererErreur(e: unknown, prefixe: string) {
    if (e instanceof SessionExpireeError) {
      seDeconnecterLocal();
      return;
    }
    setErreur(`${prefixe} : ${messageErreur(e)}`);
  }

  useEffect(() => {
    if (!utilisateurConnecte) return;
    setChargement(true);
    // La liste des utilisateurs (avec mots de passe en clair) n'est chargée
    // que pour le rôle DSI, seul à voir cet écran — pas la peine de faire
    // transiter ces données jusqu'au navigateur d'un autre rôle, même si
    // l'écran qui les affiche ne serait de toute façon pas rendu.
    const estDsi = utilisateurConnecte.role === ROLE_DSI;
    Promise.all([
      api.fetchSocietes(),
      api.fetchHistoriqueTotaux(),
      api.fetchTransactions(),
      api.fetchActions(),
      api.fetchTypes(),
      api.fetchComptes(),
      estDsi ? api.fetchUtilisateurs() : Promise.resolve([]),
    ])
      .then(([s, ht, t, a, ty, c, u]) => {
        setSocietes(s);
        setHistoriqueTotaux(ht);
        setTransactions(t);
        setActions(a);
        setTypes(ty);
        setComptes(c);
        setUtilisateurs(u);
      })
      .catch((e) => gererErreur(e, "Impossible de charger les données"))
      .finally(() => setChargement(false));
  }, [utilisateurConnecte]);

  // La table des lots d'Actions, et potentiellement de nouveaux Comptes
  // (voir ComptesService.ResoudreCompte), sont générés côté serveur à chaque
  // création/modification/suppression de transaction — jamais à l'écriture
  // des totaux par Catégorie d'une société, purement informatifs. Impossible
  // de les mettre à jour de façon optimiste côté client (la logique de
  // synchro n'est pas dupliquée ici), on les recharge donc après coup — sans
  // ça, un Compte tout juste créé reste absent de la liste locale et
  // s'affiche à tort "(supprimé)" tant que la page n'est pas rechargée.
  async function rechargerTitresEtComptes() {
    try {
      const [actionsAJour, comptesAJour] = await Promise.all([api.fetchActions(), api.fetchComptes()]);
      setActions(actionsAJour);
      setComptes(comptesAJour);
    } catch (e) {
      gererErreur(e, "Impossible de recharger les titres et comptes");
    }
  }

  // Renvoie l'id créé (ou null en cas d'échec) plutôt qu'un simple booléen :
  // nécessaire au formulaire d'ajout pour pouvoir, dans le même geste,
  // créer une première ligne de totaux (HistoriqueTotalSociete) rattachée
  // à cette société si l'utilisateur en a renseigné.
  async function ajouterSociete(societe: Omit<Societe, "id">) {
    try {
      const creee = await api.creerSociete(societe);
      setSocietes((prev) => [...prev, creee]);
      setErreur(null);
      return creee.id;
    } catch (e) {
      gererErreur(e, "Impossible d'ajouter la société");
      return null;
    }
  }

  async function modifierSociete(id: string, champs: Omit<Societe, "id">) {
    const avant = societes;
    // Optimiste : la table doit réagir immédiatement à l'enregistrement.
    setSocietes((prev) => prev.map((s) => (s.id === id ? { ...s, ...champs } : s)));
    try {
      await api.modifierSociete(id, champs);
      setErreur(null);
    } catch (e) {
      setSocietes(avant);
      gererErreur(e, "Impossible de modifier la société");
    }
  }

  async function ajouterHistoriqueTotal(ligne: Omit<HistoriqueTotalSociete, "id">) {
    try {
      const creee = await api.creerHistoriqueTotal(ligne);
      setHistoriqueTotaux((prev) => [...prev, creee]);
      setErreur(null);
      return true;
    } catch (e) {
      gererErreur(e, "Impossible d'ajouter cette ligne d'historique");
      return false;
    }
  }

  async function modifierHistoriqueTotal(id: string, champs: Omit<HistoriqueTotalSociete, "id">) {
    const avant = historiqueTotaux;
    setHistoriqueTotaux((prev) => prev.map((h) => (h.id === id ? { ...h, ...champs } : h)));
    try {
      await api.modifierHistoriqueTotal(id, champs);
      setErreur(null);
    } catch (e) {
      setHistoriqueTotaux(avant);
      gererErreur(e, "Impossible de modifier cette ligne d'historique");
    }
  }

  async function supprimerHistoriqueTotal(id: string) {
    if (!window.confirm("Supprimer cette ligne d'historique ?")) return;
    try {
      await api.supprimerHistoriqueTotal(id);
      setHistoriqueTotaux((prev) => prev.filter((h) => h.id !== id));
      setErreur(null);
    } catch (e) {
      gererErreur(e, "Impossible de supprimer cette ligne d'historique");
    }
  }

  async function ajouterType(nom: string, rentreDansCapital = true) {
    try {
      const cree = await api.creerType(nom, rentreDansCapital);
      setTypes((prev) => [...prev, cree]);
      setErreur(null);
      return true;
    } catch (e) {
      gererErreur(e, "Impossible d'ajouter ce type");
      return false;
    }
  }

  async function modifierType(id: string, nom: string, rentreDansCapital: boolean) {
    try {
      await api.modifierType(id, nom, rentreDansCapital);
      setTypes((prev) => prev.map((t) => (t.id === id ? { ...t, nom, rentreDansCapital } : t)));
      setErreur(null);
    } catch (e) {
      gererErreur(e, "Impossible de modifier ce type");
    }
  }

  async function supprimerType(id: string) {
    if (!window.confirm("Supprimer ce type ?")) return;
    try {
      await api.supprimerType(id);
      setTypes((prev) => prev.filter((t) => t.id !== id));
      setErreur(null);
    } catch (e) {
      gererErreur(e, "Impossible de supprimer ce type");
    }
  }

  async function modifierCompte(id: string, numero: string) {
    try {
      await api.modifierCompte(id, numero);
      // Nom recalculé côté serveur à partir de ce nouveau numéro (voir
      // ComptesEndpoints) : rechargé plutôt que reconstruit ici pour rester
      // fidèle au format exact généré par l'API.
      setComptes(await api.fetchComptes());
      setErreur(null);
    } catch (e) {
      gererErreur(e, "Impossible de modifier ce compte");
    }
  }

  async function supprimerCompte(id: string) {
    if (!window.confirm("Supprimer ce compte ?")) return;
    try {
      await api.supprimerCompte(id);
      setComptes((prev) => prev.filter((c) => c.id !== id));
      setErreur(null);
    } catch (e) {
      gererErreur(e, "Impossible de supprimer ce compte");
    }
  }

  async function supprimerSociete(id: string) {
    // Pas de suppression en cascade des transactions/totaux (choix délibéré,
    // voir sql/schema.sql) : une société supprimée y laisse des références
    // orphelines plutôt que d'effacer silencieusement tout son historique.
    // Les Comptes suivent une règle différente : ceux de cette société
    // qu'aucune transaction ne référence plus sont, eux, automatiquement
    // supprimés par le serveur (voir ComptesService.PurgerComptesOrphelins)
    // — seuls ceux encore utilisés par une transaction restante survivent,
    // orphelins comme le reste. On prévient précisément de ce qui va rester
    // orphelin vs. être supprimé, pour une décision éclairée.
    const nbTransactions = transactions.filter(
      (t) => t.acheteurId === id || t.cibleId === id || t.vendeurId === id,
    ).length;
    const nbComptes = comptes.filter((c) => c.detenteurId === id || c.societeEmettriceId === id).length;
    const nbTotaux = historiqueTotaux.filter((h) => h.societeId === id).length;

    const references: string[] = [];
    if (nbTransactions > 0) references.push(`${nbTransactions} transaction(s)`);
    if (nbComptes > 0) references.push(`${nbComptes} compte(s)`);
    if (nbTotaux > 0) references.push(`${nbTotaux} ligne(s) de totaux`);

    const message =
      references.length > 0
        ? `Cette société est référencée par ${references.join(", ")}. Les transactions et lignes de totaux resteront après suppression, mais afficheront une société supprimée (pas de suppression en cascade) ; les comptes de cette société qui ne sont plus utilisés par aucune transaction seront en revanche supprimés automatiquement. La supprimer quand même ?`
        : "Supprimer cette société ?";
    if (!window.confirm(message)) return;
    try {
      await api.supprimerSociete(id);
      setSocietes((prev) => prev.filter((s) => s.id !== id));
      setErreur(null);
      // Le serveur a pu purger des Comptes de cette société devenus
      // orphelins (voir ComptesService.PurgerComptesOrphelins) : la liste
      // locale doit être rechargée, sans quoi un Compte déjà supprimé côté
      // serveur resterait affiché à tort dans l'onglet Comptes.
      setComptes(await api.fetchComptes());
    } catch (e) {
      gererErreur(e, "Impossible de supprimer la société");
    }
  }

  async function ajouterTransaction(transaction: Omit<Transaction, "id">) {
    try {
      const creee = await api.creerTransaction(transaction);
      setTransactions((prev) => [...prev, creee]);
      setErreur(null);
      await rechargerTitresEtComptes();
      return true;
    } catch (e) {
      gererErreur(e, "Impossible d'ajouter la transaction");
      return false;
    }
  }

  async function modifierTransaction(id: string, champs: Omit<Transaction, "id">) {
    const avant = transactions;
    // Optimiste : la table doit réagir immédiatement à l'enregistrement.
    setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, ...champs } : t)));
    try {
      // La réponse du serveur fait autorité pour plusValue : calculée côté
      // API, sa vraie valeur n'est connue qu'une fois la requête traitée.
      const misAJour = await api.modifierTransaction(id, champs);
      setTransactions((prev) => prev.map((t) => (t.id === id ? misAJour : t)));
      setErreur(null);
      await rechargerTitresEtComptes();
    } catch (e) {
      setTransactions(avant);
      gererErreur(e, "Impossible de modifier la transaction");
    }
  }

  async function supprimerTransaction(id: string) {
    if (!window.confirm("Supprimer cette transaction ? Les calculs de participations en tiendront compte immédiatement.")) return;
    try {
      await api.supprimerTransaction(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      setErreur(null);
      await rechargerTitresEtComptes();
    } catch (e) {
      gererErreur(e, "Impossible de supprimer la transaction");
    }
  }

  async function importerSocietes(candidats: CandidatSociete[]) {
    const societesCreees: Societe[] = [];
    const historiqueCree: HistoriqueTotalSociete[] = [];
    const erreursImport: string[] = [];
    for (const { societe, totaux } of candidats) {
      let creee: Societe;
      try {
        creee = await api.creerSociete(societe);
        societesCreees.push(creee);
      } catch (e) {
        if (e instanceof SessionExpireeError) {
          seDeconnecterLocal();
          break;
        }
        erreursImport.push(`« ${societe.nom} » : ${messageErreur(e)}`);
        continue;
      }
      if (totaux) {
        try {
          historiqueCree.push(await api.creerHistoriqueTotal({ ...totaux, societeId: creee.id }));
        } catch (e) {
          if (e instanceof SessionExpireeError) {
            seDeconnecterLocal();
            break;
          }
          erreursImport.push(`« ${societe.nom} » créée, mais totaux non importés : ${messageErreur(e)}`);
        }
      }
    }
    if (societesCreees.length > 0) setSocietes((prev) => [...prev, ...societesCreees]);
    if (historiqueCree.length > 0) setHistoriqueTotaux((prev) => [...prev, ...historiqueCree]);
    return { ajoutees: societesCreees.length, erreurs: erreursImport };
  }

  async function importerTransactions(candidates: Omit<Transaction, "id">[]) {
    const creees: Transaction[] = [];
    const erreursImport: string[] = [];
    for (const candidate of candidates) {
      try {
        creees.push(await api.creerTransaction(candidate));
      } catch (e) {
        if (e instanceof SessionExpireeError) {
          seDeconnecterLocal();
          break;
        }
        erreursImport.push(messageErreur(e));
      }
    }
    if (creees.length > 0) {
      setTransactions((prev) => [...prev, ...creees]);
      await rechargerTitresEtComptes();
    }
    return { ajoutees: creees.length, erreurs: erreursImport };
  }

  // Changer d'environnement invalide aussi le jeton en cours : une session
  // ouverte sur TITRA_DEV n'a aucun sens pour TITRA_PROD (bases distinctes,
  // table Utilisateurs/Sessions propre à chacune).
  function changerEnvironnement() {
    effacerEnvironnement();
    seDeconnecterLocal();
    setEnvironnement(null);
  }

  if (!environnement) {
    return <SelecteurEnvironnement onChoisi={setEnvironnement} />;
  }

  if (verificationSession) {
    return (
      <div className="app">
        <p className="empty" style={{ textAlign: "center" }}>
          Chargement…
        </p>
      </div>
    );
  }

  if (!utilisateurConnecte) {
    return <LoginForm onConnecte={setUtilisateurConnecte} environnement={environnement} onChangerEnvironnement={changerEnvironnement} />;
  }

  // Seul le rôle DSI voit et accède à l'écran de gestion des utilisateurs
  // (seule restriction de rôle pour l'instant, sur demande explicite).
  const estDsi = utilisateurConnecte.role === ROLE_DSI;

  return (
    <div className="app">
      <header className="app-header">
        <h1>Calcul des titres</h1>
        <p className="subtitle">
          Suivez les transactions d'actions entre vos sociétés et la structure actionnariale qui en découle.
        </p>
        <div className="table-toolbar" style={{ justifyContent: "center", gap: 12, marginTop: 12 }}>
          <span className="subtitle-panel">
            Connecté : {utilisateurConnecte.email} · {utilisateurConnecte.role} · {environnement}
          </span>
          <button type="button" className="btn btn-secondary btn-small" onClick={changerEnvironnement}>
            Changer d'environnement
          </button>
          <button type="button" className="btn btn-secondary btn-small" onClick={seDeconnecter}>
            Se déconnecter
          </button>
        </div>
      </header>

      {erreur && (
        <p className="form-error" role="alert" style={{ textAlign: "center", marginBottom: 16 }}>
          {erreur}
        </p>
      )}

      <nav className="tabs">
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`tab ${onglet === o.id ? "tab-active" : ""}`}
            onClick={() => setOnglet(o.id)}
          >
            {o.label}
          </button>
        ))}
      </nav>

      {chargement ? (
        <p className="empty" style={{ textAlign: "center" }}>
          Chargement des données…
        </p>
      ) : (
        <main className="layout-wide">
          {onglet === "societes" && (
            <section className="panel">
              <h2>Sociétés</h2>
              <div className="table-toolbar">
                <button type="button" className="btn btn-primary" onClick={() => setModaleSocieteOuverte(true)}>
                  + Ajouter une société
                </button>
                <ImportSocietes societes={societes} onImport={importerSocietes} />
              </div>
              <Modal title="Ajouter une société" open={modaleSocieteOuverte} onClose={() => setModaleSocieteOuverte(false)}>
                <SocieteForm
                  onAdd={ajouterSociete}
                  onAddHistoriqueTotal={ajouterHistoriqueTotal}
                  types={types}
                  onSuccess={() => setModaleSocieteOuverte(false)}
                />
              </Modal>
              <h3>Liste des sociétés</h3>
              <SocietesTable
                societes={societes}
                historiqueTotaux={historiqueTotaux}
                transactions={transactions}
                types={types}
                onDelete={supprimerSociete}
                onUpdate={modifierSociete}
                onAddHistoriqueTotal={ajouterHistoriqueTotal}
                onUpdateHistoriqueTotal={modifierHistoriqueTotal}
                onDeleteHistoriqueTotal={supprimerHistoriqueTotal}
              />
            </section>
          )}

          {onglet === "transactions" && (
            <section className="panel">
              <h2>Transactions</h2>
              <div className="table-toolbar">
                <button type="button" className="btn btn-primary" onClick={() => setModaleTransactionOuverte(true)}>
                  + Ajouter une transaction
                </button>
                <ImportTransactions societes={societes} comptes={comptes} onImport={importerTransactions} />
              </div>
              <Modal
                title="Ajouter une transaction"
                open={modaleTransactionOuverte}
                onClose={() => setModaleTransactionOuverte(false)}
              >
                <TransactionForm
                  societes={societes}
                  types={types}
                  comptes={comptes}
                  historiqueTotaux={historiqueTotaux}
                  actions={actions}
                  onAdd={ajouterTransaction}
                  onSuccess={() => setModaleTransactionOuverte(false)}
                />
              </Modal>
              <h3>Liste des transactions</h3>
              <TransactionsTable
                transactions={transactions}
                societes={societes}
                historiqueTotaux={historiqueTotaux}
                types={types}
                comptes={comptes}
                actions={actions}
                onDelete={supprimerTransaction}
                onUpdate={modifierTransaction}
              />
            </section>
          )}

          {onglet === "comptes" && (
            <section className="panel">
              <h2>Comptes</h2>
              <p className="subtitle-panel">
                Regroupement nommé des titres détenus par un actionnaire, dédié à une seule Société émettrice et une
                seule Catégorie. Jamais créés à la main : trouvés ou créés automatiquement à la saisie d'une
                transaction ou des totaux d'une société. Détenteur/Société émettrice/Catégorie sont fixés à la
                création ; seul leur numéro reste modifiable ici (ou supprimables si non référencés).
              </p>
              <ComptesPanel societes={societes} comptes={comptes} onUpdate={modifierCompte} onDelete={supprimerCompte} />
            </section>
          )}

          {onglet === "participations" && (
            <section className="panel">
              <h2>Actionnariat</h2>
              <p className="subtitle-panel">Qui détient combien du capital de qui.</p>
              <ParticipationsTable
                societes={societes}
                historiqueTotaux={historiqueTotaux}
                transactions={transactions}
                types={types}
                comptes={comptes}
                titres={actions}
              />
            </section>
          )}

          {onglet === "administration" && (
            <section className="panel">
              <h2>Administration</h2>
              <nav className="tabs tabs-secondary">
                {SOUS_ONGLETS_ADMIN.filter((o) => o.id !== "utilisateurs" || estDsi).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={`tab ${sousOngletAdmin === o.id ? "tab-active" : ""}`}
                    onClick={() => setSousOngletAdmin(o.id)}
                  >
                    {o.label}
                  </button>
                ))}
              </nav>

              {sousOngletAdmin === "categories" && (
                <>
                  <p className="subtitle-panel">
                    Catégories de titres (ex. Action ordinaire, Action de préférence...), utilisées en suggestions sur
                    les champs Catégorie des transactions et des totaux de société.
                  </p>
                  <TypesPanel types={types} onAdd={ajouterType} onUpdate={modifierType} onDelete={supprimerType} />
                </>
              )}

              {sousOngletAdmin === "titres" && (
                <>
                  <p className="subtitle-panel">
                    Lots de titres — qui détient combien, de quelle catégorie, à quel prix. Généré automatiquement à
                    partir des transactions : lecture seule.
                  </p>
                  <TitresPanel societes={societes} actions={actions} comptes={comptes} />
                </>
              )}

              {sousOngletAdmin === "plusValues" && (
                <>
                  <p className="subtitle-panel">
                    Toutes les opérations ayant dégagé une plus ou moins-value (calculée automatiquement à partir du
                    prix d'origine des titres cédés) : lecture seule.
                  </p>
                  <PlusValuesPanel societes={societes} transactions={transactions} />
                </>
              )}

              {sousOngletAdmin === "utilisateurs" && estDsi && (
                <UtilisateursPanel
                  utilisateurs={utilisateurs}
                  onAjoute={(u) => setUtilisateurs((prev) => [...prev, u])}
                  onSupprime={(id) => setUtilisateurs((prev) => prev.filter((u) => u.id !== id))}
                />
              )}
            </section>
          )}
        </main>
      )}
    </div>
  );
}

export default App;
