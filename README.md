# Calcul des titres

Application de suivi des transactions d'actions entre sociétés, de la
structure actionnariale qui en découle, et du calcul FIFO des plus-values.

## Fonctionnalités

- **Sociétés** — fiche (ISIN, code mnémonique, pays, siège social, SIREN,
  LEI) et totaux émis par Catégorie (quantité, valeur nominale, devise),
  historisés par date d'effet. Import/export .xlsx (modèle téléchargeable).
- **Transactions** — achats/ventes d'actions entre sociétés (ou tiers hors
  groupe), une ou plusieurs Catégories par transaction, plus-value calculée
  automatiquement (FIFO). Import/export .xlsx (modèle téléchargeable ;
  numéro de compte optionnel dans le fichier).
- **Comptes** — regroupement des titres par (détenteur, société émettrice,
  Catégorie), résolus ou créés automatiquement à la saisie, jamais à la
  main. Détenteur/société/Catégorie fixés à la création ; seul le numéro
  reste modifiable ensuite. Filtres par colonne.
- **Actionnariat** — participations directes et indirectes (chemins), %
  Capital/droits de vote, détail par compte reconstitué à une date choisie
  ("Situation au").
- **Administration** (réservé au rôle DSI pour "Utilisateurs") : Catégories
  de titres, Compteur FIFO (lots), Plus-values, Utilisateurs.
- **Authentification** — email + mot de passe généré (10 caractères), en
  attendant un SSO.
- **Multi-environnement** — un écran avant la connexion pour choisir
  `TITRA_DEV` / `TITRA_RECETTE` / `TITRA_PROD`, chacun sa propre base de
  données sur le même serveur SQL.

## Architecture

Frontend React/Vite (statique, ce dépôt), servi par IIS, qui appelle une API
ASP.NET Core (`server/TitresApi`) sur le port `8091` ; l'API lit/écrit dans
SQL Server (schéma : `sql/schema.sql`). Rien en `localStorage` à part le
jeton de session et l'environnement choisi — toutes les données métier sont
partagées en base.

## Développement

```bash
npm install
npm run dev      # serveur de développement
npm run build    # build de production (tsc + vite build) -> dossier dist/
npm run lint      # oxlint
```

Pour développer avec l'API en local :

```bash
cd server/TitresApi
dotnet run       # écoute sur http://localhost:8091
```

Créez `server/TitresApi/appsettings.Development.json` (non commité) avec une
chaîne de connexion — voir la structure de
`appsettings.Production.json.example`. Le nom de base indiqué (`Database=`)
n'a pas d'effet réel : il est toujours remplacé à l'exécution par
l'environnement choisi côté client (voir `Services/Environnements.cs`).

## Déploiement

Le serveur n'a besoin d'installer **ni Node.js, ni .NET, ni git** : tout est
buildé par `.github/workflows/deploy-iis.yml` à chaque push, en deux
branches ne contenant que du build prêt à l'emploi :

- **`iis-dist`** : le frontend statique (`dist/`, `web.config` inclus), servi
  par IIS sur le port `8090`.
- **`api-dist`** : l'API .NET publiée en exécutable autonome (runtime .NET
  inclus dedans), à lancer comme service Windows sur le port `8091`.

Marche à suivre détaillée (création de la base SQL, du site IIS, du service
Windows pour l'API, ouverture des ports pare-feu) : voir le runbook fourni
séparément. En résumé, sur le serveur :

1. Exécuter `sql/schema.sql` séparément sur chacune des 3 bases de
   l'application (une base par environnement, même serveur SQL Server) :
   `TITRA_DEV`, `TITRA_RECETTE`, `TITRA_PROD` (le script crée la base
   elle-même, les tables, le compte applicatif `titres_app`). Toute
   l'application étant derrière la connexion, décommentez et complétez
   (email) le bloc de fin de fichier pour créer le tout premier compte de
   chaque environnement — sans lui, impossible de se connecter pour en
   créer d'autres depuis l'écran "Utilisateurs".
2. Télécharger et extraire le zip de la branche `iis-dist` dans le dossier
   du site IIS (port `8090`).
3. Télécharger et extraire le zip de la branche `api-dist` quelque part sur
   le serveur, créer `appsettings.Production.json` à côté de
   `TitresApi.exe` (voir `server/TitresApi/appsettings.Production.json.example`)
   avec la chaîne de connexion réelle — une seule chaîne pour les 3
   environnements, le nom de la base est substitué automatiquement par
   l'API selon l'environnement choisi — puis l'enregistrer comme service
   Windows (port `8091`).
4. Ouvrir les ports `8090` et `8091` dans le pare-feu Windows si besoin
   d'un accès depuis d'autres postes.

Pour une mise à jour : retélécharger les zips `iis-dist`/`api-dist` et
écraser les fichiers existants ; redémarrer le service Windows de l'API
après une mise à jour de `api-dist`.
