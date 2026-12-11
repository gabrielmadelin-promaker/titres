-- Nettoyage ponctuel : supprime tout Compte qui n'est plus référencé par
-- aucune ligne de transaction (ni comme acheteur, ni comme vendeur) — par
-- exemple après une suppression manuelle de transactions qui a laissé des
-- Comptes orphelins derrière elle (l'application purge désormais ces
-- Comptes automatiquement à chaque écriture de transaction ou suppression
-- de société, voir ComptesService.PurgerComptesOrphelins, mais ça ne
-- rattrape pas les orphelins déjà présents avant cette mise à jour).
--
-- Script idempotent, sans effet s'il n'y a aucun Compte orphelin — peut
-- être rejoué sans risque. À exécuter séparément sur chacune des bases
-- concernées (TITRA_DEV, TITRA_RECETTE, TITRA_PROD).

-- Aperçu : nombre de Comptes qui seront supprimés (à vérifier avant le DELETE ci-dessous).
SELECT COUNT(*) AS NombreComptesOrphelins
FROM dbo.Comptes
WHERE Id NOT IN (
    SELECT CompteAcheteurId FROM dbo.TransactionLignes WHERE CompteAcheteurId IS NOT NULL
    UNION
    SELECT CompteVendeurId FROM dbo.TransactionLignes WHERE CompteVendeurId IS NOT NULL
);
GO

DELETE FROM dbo.Comptes
WHERE Id NOT IN (
    SELECT CompteAcheteurId FROM dbo.TransactionLignes WHERE CompteAcheteurId IS NOT NULL
    UNION
    SELECT CompteVendeurId FROM dbo.TransactionLignes WHERE CompteVendeurId IS NOT NULL
);
GO
