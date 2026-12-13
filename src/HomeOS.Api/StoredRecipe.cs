namespace HomeOS.Api;

internal sealed class StoredRecipe
{
    public string? Name { get; set; }

    public int Serves { get; set; }

    public string? Ingredients { get; set; }

    public string? Method { get; set; }

    public string? Photo { get; set; }

    public string? Star { get; set; }
}
