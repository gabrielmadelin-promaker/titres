using Dapper;
using Microsoft.Data.SqlClient;

// Opérations sur les comptes (dbo.Comptes) — pas de POST : un Compte n'est
// jamais créé manuellement, uniquement résolu automatiquement (voir
// ComptesService.ResoudreCompte) depuis une transaction ou une ligne de
// totaux par Catégorie. Détenteur/Société émettrice/Catégorie sont fixés à
// la création (voir le commentaire sur le record Compte) : le PUT ne
// permet de changer que le Numero.
static class ComptesEndpoints
{
    // Enregistre les routes /api/comptes (consultation, changement de numéro, suppression).
    public static void MapComptesEndpoints(this WebApplication app)
    {
        string ConnectionString() => app.Configuration.ChaineConnexionTitres(RequeteCourante.Environnement);

        app.MapGet("/api/comptes", async () =>
        {
            await using var conn = new SqlConnection(ConnectionString());
            var comptes = await conn.QueryAsync<Compte>($"SELECT {ComptesService.ColonnesCompte} FROM dbo.Comptes ORDER BY Nom");
            return Results.Ok(comptes);
        });

        app.MapPut("/api/comptes/{id:guid}", async (Guid id, CompteNumeroInput input) =>
        {
            var numero = input.Numero?.Trim();
            if (string.IsNullOrEmpty(numero))
                return Results.BadRequest("Le numéro de compte est requis.");
            if (numero.Length > ComptesService.LongueurMaxNumero)
                return Results.BadRequest($"Le numéro de compte ne peut pas dépasser {ComptesService.LongueurMaxNumero} caractères.");

            await using var conn = new SqlConnection(ConnectionString());
            var compte = await conn.QuerySingleOrDefaultAsync<Compte>(
                $"SELECT {ComptesService.ColonnesCompte} FROM dbo.Comptes WHERE Id = @id", new { id });
            if (compte is null)
                return Results.NotFound();

            // Nom entièrement recalculé à partir des valeurs existantes
            // (jamais transmises par le client, voir CompteNumeroInput) et de
            // ce nouveau Numero — même format qu'à la création, voir
            // ComptesService.ResoudreCompte.
            var nomDetenteur = compte.DetenteurId is { } detenteurId
                ? await conn.QuerySingleOrDefaultAsync<string>("SELECT Nom FROM dbo.Societes WHERE Id = @detenteurId", new { detenteurId })
                  ?? "(société supprimée)"
                : compte.DetenteurNomExterne!;
            var nomSociete = compte.SocieteEmettriceId is { } societeId
                ? await conn.QuerySingleOrDefaultAsync<string>("SELECT Nom FROM dbo.Societes WHERE Id = @societeId", new { societeId })
                  ?? "(société supprimée)"
                : "(société émettrice non renseignée)";
            var nom = $"{nomDetenteur} - {nomSociete} - {compte.Type ?? "Non catégorisé"} - {numero}";

            var lignes = await conn.ExecuteAsync(
                "UPDATE dbo.Comptes SET Nom = @nom, Numero = @numero WHERE Id = @id", new { id, nom, numero });
            return lignes > 0 ? Results.NoContent() : Results.NotFound();
        });

        app.MapDelete("/api/comptes/{id:guid}", async (Guid id) =>
        {
            await using var conn = new SqlConnection(ConnectionString());
            // Un Compte encore référencé (ligne de transaction, lot de titres) ne
            // peut pas être supprimé silencieusement : la référence resterait
            // orpheline (affichée "(supprimé)" côté client) sans que personne ne
            // comprenne pourquoi le compte a disparu des transactions passées.
            var nombreReferences = await conn.ExecuteScalarAsync<int>(
                "SELECT " +
                "(SELECT COUNT(*) FROM dbo.TransactionLignes WHERE CompteAcheteurId = @id OR CompteVendeurId = @id) + " +
                "(SELECT COUNT(*) FROM dbo.Actions WHERE CompteId = @id)",
                new { id });
            if (nombreReferences > 0)
                return Results.BadRequest(
                    $"Impossible de supprimer ce compte : encore utilisé par {nombreReferences} ligne(s) de transaction ou lot(s) de titres.");

            await conn.ExecuteAsync("DELETE FROM dbo.Comptes WHERE Id = @id", new { id });
            return Results.NoContent();
        });
    }
}
