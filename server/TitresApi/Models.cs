// Formes de données (enregistrements reçus/renvoyés par l'API, projections
// internes utilisées pour construire les requêtes Dapper) — aucune logique
// ici, voir Services/ pour les règles métier et Endpoints/ pour les
// opérations HTTP qui les exposent.

// Isin/CodeMnemonique : identifiants de place du titre (facultatifs,
// jamais validés au format — texte libre).
record Societe(Guid Id, string Nom, string? Isin, string? CodeMnemonique, string? Pays, string? SiegeSocial, string? Siren, string? Lei);

record SocieteInput(
    string? Nom,
    string? Isin = null,
    string? CodeMnemonique = null,
    string? Pays = null,
    string? SiegeSocial = null,
    string? Siren = null,
    string? Lei = null);

record SocieteUpdate(string? Nom, string? Isin, string? CodeMnemonique, string? Pays, string? SiegeSocial, string? Siren, string? Lei);

// Une ligne (= un Type) de la ventilation du nombre d'actions d'une société
// à une date d'effet donnée (voir HistoriqueTotalSociete). ValeurNominale
// est propre à cette Catégorie (pas à la société, voir Societe) — sa
// devise est celle du parent, HistoriqueTotalSociete.Devise. Numero : champ
// d'entrée uniquement (jamais stocké sur HistoriqueTotalActionsType, donc
// toujours null en lecture) — numéro personnalisé à donner au Compte de la
// société émettrice pour cette Catégorie s'il doit être créé (voir
// ComptesService.AssurerComptesParType/ResoudreCompte), ignoré si un Compte
// existe déjà pour cette Catégorie.
record LigneActionsParType(string? Type, decimal Quantite, decimal? ValeurNominale = null, string? Numero = null);

// Projection brute d'une ligne de dbo.HistoriqueTotalActionsType, avec
// l'id de son parent — utilisée uniquement pour regrouper les lignes par
// ligne d'historique dans HistoriqueTotauxService.ChargerHistoriqueTotaux.
record LigneActionsParTypeAvecParent(Guid HistoriqueTotalSocieteId, string? Type, decimal Quantite, decimal? ValeurNominale);

// Le total émis par une société à une date d'effet donnée — voir
// dbo.HistoriqueTotauxSociete. Le nombre total d'actions n'est pas une
// colonne : c'est la somme de ActionsParType (voir dbo.HistoriqueTotalActionsType),
// jamais stockée directement (même principe que PlusValue sur Transactions).
// Seuls les droits de vote théorique/exerçable restent un nombre global.
// Devise : celle de la ValeurNominale par Catégorie (ActionsParType), une
// seule pour toute la ligne — jamais null (toujours "EUR" par défaut si non
// précisée, voir HistoriqueTotauxEndpoints).
record HistoriqueTotalSociete(
    Guid Id, Guid SocieteId, string DateEffet,
    decimal? NombreTotalDroitVoteTheorique, decimal? NombreTotalDroitVoteExercable,
    string Devise,
    IReadOnlyList<LigneActionsParType> ActionsParType);

record HistoriqueTotalSocieteInput(
    Guid SocieteId, string? DateEffet,
    decimal? NombreTotalDroitVoteTheorique, decimal? NombreTotalDroitVoteExercable,
    string? Devise,
    List<LigneActionsParType>? ActionsParType);

// Projection (sans le détail par Type) d'une ligne de dbo.HistoriqueTotauxSociete,
// utilisée pour construire HistoriqueTotalSociete dans HistoriqueTotauxService.ChargerHistoriqueTotaux.
record HistoriqueTotalSocieteSansDetail(
    Guid Id, Guid SocieteId, string DateEffet, decimal? NombreTotalDroitVoteTheorique, decimal? NombreTotalDroitVoteExercable, string Devise);

// Projection du total en vigueur à une date donnée (voir TransactionsService.ValiderBornesParticipation) :
// Id sert à retrouver la somme des lignes HistoriqueTotalActionsType correspondantes.
record TotauxSociete(Guid Id, decimal? NombreTotalDroitVoteTheorique, decimal? NombreTotalDroitVoteExercable);

// Une catégorie de titre (A, B, C...) — voir dbo.Types. Sert de suggestions
// sur les champs Categorie (Transactions/Actions), qui restent du texte
// libre. RentreDansCapital : si faux, les quantités de cette Catégorie
// n'entrent pas dans le total d'actions utilisé comme dénominateur du %
// Capital (voir TransactionsService.ValiderBornesParticipation et
// participations.ts côté frontend) — vrai par défaut.
record TypeTitre(Guid Id, string Nom, bool RentreDansCapital);

record TypeTitreInput(string? Nom, bool RentreDansCapital = true);

// Regroupement nommé des titres détenus par un actionnaire, dédié à une
// seule Société émettrice ET une seule Catégorie — voir dbo.Comptes.
// DetenteurId/DetenteurNomExterne : même convention que pour
// Transactions/Actions (l'un des deux, jamais les deux). DetenteurId/
// SocieteEmettriceId/Type sont fixés à la création (voir
// ComptesService.ResoudreCompte) et jamais modifiables ensuite — les
// Actions/TransactionLignes qui référencent ce Compte en dépendent, un
// changement rétroactif leur réattribuerait silencieusement un autre
// détenteur/une autre société/une autre Catégorie. Numero : le segment
// final du Nom auto-généré ("Détenteur - Société émettrice - Catégorie -
// Numero") — seul champ modifiable après création (voir
// ComptesEndpoints/CompteNumeroInput, qui recalcule alors tout le Nom) —
// null pour un compte créé avant l'introduction de ce champ (Nom reste
// alors inchangé tant que le Numero n'est pas renseigné).
record Compte(Guid Id, Guid? DetenteurId, string? DetenteurNomExterne, Guid? SocieteEmettriceId, string? Type, string Nom, string? Numero);

// Entrée de PUT /api/comptes/{id} : seul le Numero peut être modifié après
// création (voir le commentaire sur Compte ci-dessus) — Nom est recalculé
// côté serveur à partir des valeurs existantes (jamais transmis par le
// client).
record CompteNumeroInput(string? Numero);

// Une transaction entre deux parties concernant une société cible — les
// mouvements d'actions eux-mêmes sont dans Lignes (une transaction peut
// porter sur plusieurs Catégories à la fois, voir dbo.TransactionLignes) ;
// seuls les droits de vote théorique/exerçable restent des nombres globaux,
// non ventilés par Catégorie.
record Transaction(
    Guid Id,
    Guid? AcheteurId,
    string? AcheteurNomExterne,
    Guid CibleId,
    string Date,
    decimal? NombreDroitVoteTheorique,
    decimal? NombreDroitVoteExercable,
    Guid? VendeurId,
    string? VendeurNomExterne,
    decimal? PrixAction,
    // Devise de PrixAction (code ISO 4217, ex. EUR, USD) : sans incidence
    // tant que PrixAction est null, jamais null elle-même ("EUR" par défaut
    // si non précisée, voir TransactionsEndpoints).
    string Devise,
    IReadOnlyList<LigneTransaction> Lignes);

record TransactionInput(
    Guid? AcheteurId,
    string? AcheteurNomExterne,
    Guid CibleId,
    string Date,
    decimal? NombreDroitVoteTheorique,
    decimal? NombreDroitVoteExercable,
    Guid? VendeurId,
    string? VendeurNomExterne,
    decimal? PrixAction,
    string? Devise,
    List<LigneTransactionInput>? Lignes);

// Un mouvement d'actions d'une Catégorie donnée au sein d'une transaction —
// voir dbo.TransactionLignes. PlusValue n'est jamais stockée : recalculée à
// chaque lecture, par ligne (voir PlusValueService.CalculerPlusValues).
record LigneTransaction(Guid Id, string? Categorie, decimal NombreActions, Guid? CompteAcheteurId, Guid? CompteVendeurId, decimal? PlusValue);

// NumeroCompteAcheteur/NumeroCompteVendeur : numéro à donner au compte s'il
// doit être créé pour ce camp (ignoré si CompteXId est renseigné, ou si le
// compte existe déjà pour ce détenteur/société/Catégorie) — voir
// ComptesService.ResoudreCompte, qui refuse une création avec un numéro
// vide ; le reste du nom ("Détenteur - Société émettrice - Catégorie - ")
// n'est lui jamais personnalisable ici.
record LigneTransactionInput(
    string? Categorie, decimal? NombreActions, Guid? CompteAcheteurId, Guid? CompteVendeurId,
    string? NumeroCompteAcheteur = null, string? NumeroCompteVendeur = null);

// Projection brute d'une ligne de dbo.TransactionLignes, avec l'id de son
// parent — utilisée uniquement pour regrouper les lignes par transaction
// dans TransactionsService.ChargerTransactions.
record LigneTransactionAvecParent(Guid Id, Guid TransactionId, string? Categorie, decimal NombreActions, Guid? CompteAcheteurId, Guid? CompteVendeurId);

// Projection (sans les lignes) d'une transaction, utilisée pour construire
// Transaction dans TransactionsService.ChargerTransactions.
record TransactionSansLignes(
    Guid Id, Guid? AcheteurId, string? AcheteurNomExterne, Guid CibleId, string Date,
    decimal? NombreDroitVoteTheorique, decimal? NombreDroitVoteExercable,
    Guid? VendeurId, string? VendeurNomExterne, decimal? PrixAction, string Devise);

// Projection minimale d'une transaction pour TransactionsService.ValiderBornesParticipation :
// seules les colonnes qui contribuent aux totaux par actionnaire (NombreActions
// est la somme des lignes de cette transaction, voir la requête appelante).
record LigneParticipation(
    Guid? AcheteurId, Guid? VendeurId, decimal? NombreActions, decimal? NombreDroitVoteTheorique, decimal? NombreDroitVoteExercable);

// Lot en mémoire (jamais écrit en base), pour rejouer le FIFO lors du
// calcul de PlusValue à la lecture — voir PlusValueService.
class LotMemoire
{
    public decimal Quantite;
    public decimal? PrixInitial;
}

// Lot en mémoire le temps du recalcul complet de dbo.Actions (voir
// TitresLotsService.RecalculerTousLesLots) : contrairement à LotMemoire, porte
// aussi PrixAcquisition/DateAcquisition/TransactionOrigineId, puisque ceux-ci
// finissent bien écrits en base (pas seulement un prix moyen de passage).
class LotRecalcul
{
    public decimal Quantite;
    public decimal? PrixInitial;
    public decimal? PrixAcquisition;
    public required string DateAcquisition;
    public Guid TransactionOrigineId;
}

// Projection chronologique d'une ligne de transaction, pour le recalcul
// complet des lots dans TitresLotsService.RecalculerTousLesLots.
record LigneTransactionPourRecalculTitres(
    Guid TransactionId, string Date, Guid CibleId, decimal? PrixAction,
    Guid? AcheteurId, string? AcheteurNomExterne, Guid? VendeurId, string? VendeurNomExterne,
    string? Categorie, decimal NombreActions, Guid? CompteAcheteurId, Guid? CompteVendeurId);

// Projection minimale d'une ligne de transaction pour PlusValueService.CalculerPlusValues
// (jointe à sa transaction parente pour les champs partagés).
record LigneTransactionPourPlusValue(
    Guid LigneId, Guid? AcheteurId, string? AcheteurNomExterne, Guid CibleId, decimal NombreActions,
    string? Categorie, Guid? VendeurId, string? VendeurNomExterne,
    Guid? CompteAcheteurId, Guid? CompteVendeurId, decimal? PrixAction);

// Projection d'une ligne (un lot) de dbo.Actions.
record Titre(
    Guid Id,
    Guid SocieteEmettriceId,
    string? Categorie,
    Guid? SocieteDetentriceId,
    string? DetenteurNomExterne,
    Guid? CompteId,
    decimal Quantite,
    decimal? PrixInitial,
    decimal? PrixAcquisition,
    string? DateAcquisition,
    Guid? TransactionOrigineId);

record SessionInfo(string Email, string Role);

record LoginInput(string? Email, string? MotDePasse);

// Utilisé uniquement pour la vérification du mot de passe au login : jamais
// renvoyé tel quel au client (le login ne renvoie que email/role/token).
record UtilisateurAuth(Guid Id, string Email, string MotDePasse, string Role);

// MotDePasse est ici volontairement inclus dans ce qui est renvoyé au
// client (liste et création) : c'est le seul moyen, en attendant le SSO,
// qu'un administrateur puisse le relire pour le communiquer.
record Utilisateur(Guid Id, string Email, string MotDePasse, string Role, DateTime CreeLe);

record UtilisateurInput(string? Email, string? Role);

// Cours de clôture de la veille pour une Société cotée, via Yahoo Finance
// (voir CoursService) — CodeMnemonique doit être au format attendu par
// Yahoo Finance (symbole + suffixe de marché, ex. "MC.PA", "ASML.AS" ;
// pas de suffixe pour les valeurs US, ex. "AAPL"). ClotureVeille et Date
// sont null en cas d'erreur (voir Erreur) ou si CodeMnemonique n'est pas
// renseigné.
record CoursCloture(string CodeMnemonique, decimal? ClotureVeille, string? Date, string? Erreur);
