-- Déplace le prix de l'action (Transactions.PrixAction) vers
-- TransactionLignes : propre à chaque Catégorie d'une transaction plutôt
-- qu'une seule valeur partagée par toutes ses lignes (la devise, elle,
-- reste partagée — Transactions.Devise, inchangée).
--
-- À exécuter séparément sur chacune des 3 bases (TITRA_DEV, TITRA_RECETTE,
-- TITRA_PROD).

ALTER TABLE dbo.TransactionLignes ADD PrixAction DECIMAL(18,4) NULL;
GO

-- Reprise : chaque ligne existante récupère le prix jusqu'ici partagé par
-- toute sa transaction.
UPDATE tl
SET tl.PrixAction = t.PrixAction
FROM dbo.TransactionLignes tl
JOIN dbo.Transactions t ON t.Id = tl.TransactionId;
GO

ALTER TABLE dbo.TransactionLignes ADD CONSTRAINT CK_TransactionLignes_PrixAction CHECK (PrixAction >= 0);
GO

ALTER TABLE dbo.Transactions DROP CONSTRAINT CK_Transactions_PrixAction;
GO

ALTER TABLE dbo.Transactions DROP COLUMN PrixAction;
GO
