using HomeOS.Api;
using HomeOS.Api.Contracts;
using System.Net;
using System.Net.Http.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class MealApiTests
{
    private const string SyntheticPhoto = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxqiiivuz+VD//2Q==";
    private static readonly Uri Cookbook = new("/api/v1/household/cookbook", UriKind.Relative);
    private static readonly Uri Groceries = new("/api/v1/household/groceries", UriKind.Relative);

    [Test]
    public async Task StagedRecipesSurviveRestartAndRejectAStaleCookbook()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-meals-");
        string source = Path.Combine(folder.FullName, "legacy.json");
        string database = Path.Combine(folder.FullName, "staged.db");
        var household = Guid.NewGuid();
        await File.WriteAllTextAsync(source, """
            {"rev":1,"items":[],"recipes":[{"name":"Soup","ingredients":"2 carrots","method":"Cook"}],"meals":{"2028-02-29":"Soup"},"portions":{"2028-02-29":6},"events":[]}
            """);
        try
        {
            HouseholdSections.Stage(source, database, household);
            await using IsolatedHost first = new("Local", database, household.ToString());
            using HttpClient client = first.CreateClient();
            using HttpResponseMessage initial = await client.GetAsync(Cookbook);
            string original = await initial.Content.ReadAsStringAsync();
            string revision = initial.Headers.ETag?.Tag ?? "";
            using HttpResponseMessage saved = await Write(client, revision, RiceCookbook(favorite: true));
            string updatedTag = saved.Headers.ETag?.Tag ?? "";

            // Act
            await using IsolatedHost restarted = new("Local", database, household.ToString());
            using HttpClient again = restarted.CreateClient();
            using HttpResponseMessage latest = await again.GetAsync(Cookbook);
            string body = await latest.Content.ReadAsStringAsync();
            using HttpResponseMessage stale = await Write(again, revision, RiceCookbook(favorite: false));
            string afterStale = await again.GetStringAsync(Cookbook);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(original, Does.Contain("Soup").And.Contain("\"serves\":4").And.Contain("\"portions\":6"),
                    "A staged recipe without a serving count should default to four and keep its portion.");
                Assert.That(latest.Headers.CacheControl?.NoStore, Is.True, "Recipe photos and plans are private household data.");
                Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A current cookbook revision should be editable.");
                Assert.That(body, Does.Contain("Rice").And.Contain("\"favorite\":true").And.Not.Contain("Soup"),
                    "The saved cookbook should still be there after a restart.");
                Assert.That(updatedTag, Is.Not.EqualTo(revision), "Saving must advance the cookbook version.");
                Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionFailed), "A stale screen must not overwrite a newer cookbook.");
                Assert.That(await stale.Content.ReadAsStringAsync(), Does.Contain("Plans changed"), "The conflict should tell the household to reopen the dinner.");
                Assert.That(afterStale, Does.Contain("Rice").And.Contain("\"favorite\":true"), "The rejected write should leave the saved cookbook in place.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public async Task PlanningADinnerScalesIngredientsAndReopensPurchasedItems()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage groceries = await client.GetAsync(Groceries);
        using HttpResponseMessage seeded = await WriteGroceries(client, groceries.Headers.ETag?.Tag ?? "", [new GroceryItem("salt", true)]);
        using HttpResponseMessage cookbook = await client.GetAsync(Cookbook);
        string revision = cookbook.Headers.ETag?.Tag ?? "";
        string groceryRevision = cookbook.Headers.GetValues("X-Grocery-Revision").Single();

        // Act
        using HttpResponseMessage saved = await Write(client, revision, RiceCookbook(favorite: true, portions: 6, shop: true, groceryRevision: groceryRevision));
        string items = await client.GetStringAsync(Groceries);
        using HttpResponseMessage review = await client.GetAsync(new Uri("/api/v1/household/cookbook/shopping?start=2028-02-29", UriKind.Relative));
        string shopping = await review.Content.ReadAsStringAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(seeded.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The purchased seasoning should be stored before dinner is planned.");
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "Saving a dinner and its groceries should succeed together.");
            Assert.That(saved.Headers.GetValues("X-Grocery-Revision").Single(), Is.Not.EqualTo(groceryRevision), "Adding ingredients should advance the grocery version.");
            Assert.That(items, Does.Contain("3 cups rice").And.Contain("0.75 cup beans").And.Contain("2.25 cups stock").And.Contain("\"name\":\"salt\",\"done\":false"),
                "Scaled ingredients should be added and a purchased match should be reopened.");
            Assert.That(shopping, Does.Contain("\"nights\":1").And.Contain("\"listed\":true").And.Contain("Takeout"),
                "The review should mark lines already on the open list and name dinners without a recipe.");
        }
    }

    [Test]
    public async Task AStaleGroceryListRollsBackTheDinner()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient first = host.CreateClient();
        using HttpClient second = host.CreateClient();
        using HttpResponseMessage cookbook = await first.GetAsync(Cookbook);
        string revision = cookbook.Headers.ETag?.Tag ?? "";
        string groceryRevision = cookbook.Headers.GetValues("X-Grocery-Revision").Single();
        using HttpResponseMessage other = await WriteGroceries(second, groceryRevision, [new GroceryItem("Bread", false)]);

        // Act
        using HttpResponseMessage saved = await Write(first, revision, RiceCookbook(favorite: false, portions: 4, shop: true, groceryRevision: groceryRevision));
        string body = await first.GetStringAsync(Cookbook);
        string items = await first.GetStringAsync(Groceries);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(other.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The other screen should save the grocery list first.");
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionFailed), "A stale grocery revision should reject the combined save.");
            Assert.That(await saved.Content.ReadAsStringAsync(), Does.Contain("List changed"), "The review should explain that the list changed.");
            Assert.That(body, Does.Not.Contain("Rice"), "The dinner should stay unsaved when the grocery write is rejected.");
            Assert.That(items, Does.Contain("Bread").And.Not.Contain("cups rice"), "The grocery list from the other screen should remain.");
        }
    }

    [Test]
    public async Task SuggestionsPreferAnUnplannedFavorite()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Cookbook);
        object[] recipes =
        [
            Recipe("Pasta", "noodles", favorite: true),
            Recipe("Salad", "lettuce", favorite: true),
            Recipe("Soup", "broth", favorite: false),
        ];
        object[] meals = [new { day = "2028-02-29", name = "Pasta", portions = 4 }];
        using HttpResponseMessage saved = await Write(client, initial.Headers.ETag?.Tag ?? "", new { recipes, meals });

        // Act
        using HttpResponseMessage suggested = await client.GetAsync(new Uri("/api/v1/household/cookbook/suggestions?start=2028-02-29", UriKind.Relative));
        string choices = await suggested.Content.ReadAsStringAsync();
        using HttpResponseMessage excluded = await client.GetAsync(new Uri("/api/v1/household/cookbook/suggestions?start=2028-02-29&current=Salad", UriKind.Relative));
        string withoutSalad = await excluded.Content.ReadAsStringAsync();
        using HttpResponseMessage invalid = await client.GetAsync(new Uri("/api/v1/household/cookbook/suggestions?start=yesterday", UriKind.Relative));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "The suggestion cookbook should save.");
            Assert.That(choices, Does.Contain("Salad").And.Not.Contain("Pasta").And.Not.Contain("Soup"),
                "An unplanned favorite should be preferred over planned dishes and unstarred recipes.");
            Assert.That(withoutSalad, Does.Contain("Soup").And.Not.Contain("Salad"),
                "Excluding the current dinner should reveal the remaining unplanned recipe.");
            Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Suggestion requires a calendar date.");
        }
    }

    [Test]
    public async Task ScalesTheLegacyRiceRecipeAndRejectsInvalidPhotos()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Cookbook);
        string revision = initial.Headers.ETag?.Tag ?? "";
        var scale = new { ingredients = "2 cups rice\n½ cup beans\n1 1/2 cups stock\nsalt", serves = 4, portions = 6 };
        object[] recipes = [Recipe("Rice", "2 cups rice", photo: "data:image/svg+xml;base64,PHN2Zy8+")];

        // Act
        using HttpResponseMessage preview = await client.PostAsJsonAsync(new Uri("/api/v1/household/cookbook/scale", UriKind.Relative), scale);
        string lines = await preview.Content.ReadAsStringAsync();
        using HttpResponseMessage rejected = await Write(client, revision, new { recipes, meals = Array.Empty<object>() });
        using HttpResponseMessage unversioned = await client.PutAsJsonAsync(Cookbook, RiceCookbook(favorite: false));
        string unchanged = await client.GetStringAsync(Cookbook);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(lines, Does.Contain("3 cups rice").And.Contain("0.75 cup beans").And.Contain("2.25 cups stock").And.Contain("salt"),
                "The preview should use the same quantities as the household cookbook.");
            Assert.That(rejected.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "Recipe photos must be small JPEG images.");
            Assert.That(await rejected.Content.ReadAsStringAsync(), Does.Contain("JPEG"), "The photo error should name the accepted image type.");
            Assert.That(unversioned.StatusCode, Is.EqualTo(HttpStatusCode.PreconditionRequired), "Saving requires the cookbook version the household saw.");
            Assert.That(unchanged, Does.Not.Contain("Rice"), "Rejected writes must leave the cookbook empty.");
        }
    }

    [Test]
    public async Task HouseholdsDoNotShareRecipesAndCloudHasNoCookbook()
    {
        // Arrange
        DirectoryInfo folder = Directory.CreateTempSubdirectory("homeos-meal-isolation-");
        string source = Path.Combine(folder.FullName, "legacy.json");
        string database = Path.Combine(folder.FullName, "staged.db");
        var household = Guid.NewGuid();
        await File.WriteAllTextAsync(source, """
            {"rev":1,"items":[],"recipes":[{"name":"Soup","ingredients":"2 carrots","method":"Cook"}],"meals":{},"events":[]}
            """);
        try
        {
            HouseholdSections.Stage(source, database, household);
            await using IsolatedHost owner = new("Local", database, household.ToString());
            await using IsolatedHost outsider = new("Local", database, Guid.NewGuid().ToString());
            await using IsolatedHost cloud = new("Cloud");
            using HttpClient ownerClient = owner.CreateClient();
            using HttpClient outsiderClient = outsider.CreateClient();
            using HttpClient cloudClient = cloud.CreateClient();

            // Act
            string owned = await ownerClient.GetStringAsync(Cookbook);
            string other = await outsiderClient.GetStringAsync(Cookbook);
            using HttpResponseMessage hidden = await cloudClient.GetAsync(Cookbook);

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(owned, Does.Contain("Soup"), "The owning household should see its staged recipe.");
                Assert.That(other, Does.Not.Contain("Soup"), "Another household in the same file should not see those recipes.");
                Assert.That(hidden.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Cloud should not expose household recipes or meal plans.");
            }
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Test]
    public async Task NonAsciiQuantitiesStayTextAndDoNotBreakTheShoppingReview()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Cookbook);
        string revision = initial.Headers.ETag?.Tag ?? "";
        object[] recipes = [Recipe("Rice", "٢ cups rice\n２ cups stock")];
        object[] meals = [new { day = "2028-02-29", name = "Rice", portions = 8 }];

        // Act
        using HttpResponseMessage saved = await Write(client, revision, new { recipes, meals });
        using HttpResponseMessage preview = await client.PostAsJsonAsync(
            new Uri("/api/v1/household/cookbook/scale", UriKind.Relative),
            new { ingredients = "٢ cups rice", serves = 4, portions = 8 });
        string scaled = await preview.Content.ReadAsStringAsync();
        using HttpResponseMessage review = await client.GetAsync(new Uri("/api/v1/household/cookbook/shopping?start=2028-02-29", UriKind.Relative));
        string shopping = await review.Content.ReadAsStringAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A recipe can keep a quantity written with non-ASCII digits.");
            Assert.That(preview.StatusCode, Is.EqualTo(HttpStatusCode.OK), "Previewing that quantity must not fail the request.");
            Assert.That(scaled, Does.Contain("٢ cups rice"), "Non-ASCII digits should stay unscaled text.");
            Assert.That(review.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The shopping review must still load after the recipe is saved.");
            Assert.That(shopping, Does.Contain("٢ cups rice").And.Contain("２ cups stock"), "The review should repeat the original unscaled lines.");
        }
    }

    [Test]
    public async Task RejectsRecipeNamesThatDifferOnlyByCase()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Cookbook);
        object[] recipes = [Recipe("Rice", "rice"), Recipe("rice", "more rice")];

        // Act
        using HttpResponseMessage saved = await Write(client, initial.Headers.ETag?.Tag ?? "", new { recipes, meals = Array.Empty<object>() });
        string problem = await saved.Content.ReadAsStringAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A household cannot store two recipes with the same name.");
            Assert.That(problem, Does.Contain("different recipe name"), "The problem details should explain the duplicate name.");
        }
    }

    [Test]
    public async Task RejectsACookbookPutLargerThanTwoMegabytes()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        var body = new
        {
            recipes = new[] { Recipe("Stew", new string('a', 2_100_000)) },
            meals = Array.Empty<object>(),
        };

        // Act
        using HttpResponseMessage saved = await client.PutAsJsonAsync(Cookbook, body);

        // Assert
        Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.RequestEntityTooLarge), "A cookbook upload above 2 MB should be refused before it is stored.");
    }

    [Test]
    public async Task RejectsAnUnboundedScalingPreview()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage preview = await client.PostAsJsonAsync(
            new Uri("/api/v1/household/cookbook/scale", UriKind.Relative),
            new { ingredients = new string('a', CookbookRules.StorageLimit + 1), serves = 4, portions = 4 });
        string problem = await preview.Content.ReadAsStringAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(preview.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A scaling preview has to stay within the cookbook size limit.");
            Assert.That(problem, Does.Contain("too long"), "The problem details should explain that the ingredient list is too long.");
        }
    }

    [Test]
    public void RejectsACookbookThatExceedsStorageWithoutAPhoto()
    {
        // Arrange
        var draft = new CookbookRequest(
            [new RecipeRequest("Stew", 4, "water", new string('a', CookbookRules.StorageLimit), null, false)],
            [],
            null);

        // Act
        bool saved = CookbookRules.TryNormalize(draft, out _, out string title);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved, Is.False, "The storage limit applies even when the cookbook has no photo.");
            Assert.That(title, Does.Contain("nearly full"), "The household should be told the cookbook is too large.");
        }
    }

    [Test]
    public void RejectsAPhotoWhenTheCookbookExceedsHouseholdStorage()
    {
        // Arrange
        var draft = new CookbookRequest(
            [new RecipeRequest("Stew", 4, "water", new string('a', CookbookRules.StorageLimit), "data:image/jpeg;base64," + SyntheticPhoto, false)],
            [],
            null);

        // Act
        bool saved = CookbookRules.TryNormalize(draft, out _, out string title);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(saved, Is.False, "A recipe photo should be refused when the cookbook no longer fits.");
            Assert.That(title, Does.Contain("nearly full"), "The household should be told to remove a photo.");
        }
    }

    [Test]
    public async Task RejectsRecipesMealsAndPreviewsTheHouseholdCannotSave()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage initial = await client.GetAsync(Cookbook);
        string revision = initial.Headers.ETag?.Tag ?? "";
        string groceryRevision = initial.Headers.GetValues("X-Grocery-Revision").Single();
        var rice = new RecipeRequest("Rice", 4, "rice", "Simmer", null, false);
        var dinner = new MealRequest("2028-02-29", "Rice", 4);
        CookbookRequest[] rejected =
        [
            new(null, [], null),
            new([], null, null),
            new(Enumerable.Range(0, 501).Select(index => rice with { Name = $"Dish {index}" }).ToArray(), [], null),
            new([rice], Enumerable.Range(0, 367).Select(index => new MealRequest(new DateOnly(2028, 1, 1).AddDays(index).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), "Rice", 4)).ToArray(), null),
            new([rice, rice], [dinner], null),
            new([rice with { Name = " " }], [], null),
            new([rice with { Name = "Ri\u0001ce" }], [], null),
            new([rice with { Name = new string('n', 201) }], [], null),
            new([rice with { Serves = 0 }], [], null),
            new([rice with { Serves = 101 }], [], null),
            new([rice with { Ingredients = " " }], [], null),
            new([rice with { Method = "bad\u0001" }], [], null),
            new([rice], [new MealRequest("nope", "Rice", 4)], null),
            new([rice], [dinner, dinner], null),
            new([rice], [new MealRequest("2028-02-29", " ", 4)], null),
            new([rice], [new MealRequest("2028-02-29", "Rice", 0)], null),
            new([rice], [dinner], new GroceryAdditionRequest("", ["ok"], null, null)),
            new([rice], [dinner], new GroceryAdditionRequest(groceryRevision, ["ok"], "Rice", "2028-02-29")),
            new([rice], [dinner], new GroceryAdditionRequest(groceryRevision, [" "], null, null)),
            new([rice], [dinner], new GroceryAdditionRequest(groceryRevision, [new string('a', 241)], null, null)),
            new([rice], [dinner], new GroceryAdditionRequest(groceryRevision, null, "Missing", "2028-02-29")),
            new([new RecipeRequest("Long", 4, new string('b', 241), "Cook", null, false)], [new MealRequest("2028-02-29", "Long", 4)], new GroceryAdditionRequest(groceryRevision, null, "Long", "2028-02-29")),
            new([rice], [dinner], new GroceryAdditionRequest(groceryRevision, null, "Rice", "not-a-day")),
        ];
        const string Check = "Check the recipe name, servings, ingredients and photo.";
        const string Ingredient = "Select at least one ingredient.";
        // One title per draft above, in the same order.
        string[] expected =
        [
            Check, Check, Check, Check, "Choose a different recipe name.",
            Check, Check, Check, Check, Check, Check, Check, Check, Check, Check, Check,
            Check, Check, Ingredient, Check, Check, Check, Check,
        ];

        // Act
        string[] answers = await Task.WhenAll(rejected.Select(async draft =>
        {
            using HttpResponseMessage response = await Write(client, revision, draft);
            Microsoft.AspNetCore.Mvc.ProblemDetails? problem = await response.Content.ReadFromJsonAsync<Microsoft.AspNetCore.Mvc.ProblemDetails>();
            return $"{(int)response.StatusCode} {problem?.Title}";
        }));
        using HttpResponseMessage scale = await client.PostAsJsonAsync(new Uri("/api/v1/household/cookbook/scale", UriKind.Relative), new { ingredients = "salt", serves = 0, portions = 4 });
        using HttpResponseMessage portions = await client.PostAsJsonAsync(new Uri("/api/v1/household/cookbook/scale", UriKind.Relative), new { ingredients = "salt", serves = 4, portions = 101 });
        using HttpResponseMessage shopping = await client.GetAsync(new Uri("/api/v1/household/cookbook/shopping?start=9999-12-30", UriKind.Relative));
        string unchanged = await client.GetStringAsync(Cookbook);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(answers, Is.EqualTo(expected.Select(title => $"400 {title}")), "Each draft should be refused for the one rule it breaks.");
            Assert.That(scale.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A preview needs a serving count from 1 to 100.");
            Assert.That(portions.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A preview cannot exceed 100 portions.");
            Assert.That(shopping.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A shopping review needs a week that fits on the calendar.");
            Assert.That(unchanged, Does.Not.Contain("Rice"), "Rejected cookbook writes should not publish a recipe.");
        }
    }

    [Test]
    public async Task StopsAddingGroceriesWhenTheListReachesItsLimit()
    {
        // Arrange
        await using IsolatedHost host = new();
        using HttpClient client = host.CreateClient();
        using HttpResponseMessage groceries = await client.GetAsync(Groceries);
        GroceryItem[] full = Enumerable.Range(0, 1000).Select(index => new GroceryItem($"Item {index}", false)).ToArray();
        GroceryItem[] overflow = [.. full, new GroceryItem("One more", false)];
        using HttpResponseMessage seeded = await WriteGroceries(client, groceries.Headers.ETag?.Tag ?? "", full);
        using HttpResponseMessage tooMany = await WriteGroceries(client, groceries.Headers.ETag?.Tag ?? "", overflow);
        using HttpResponseMessage cookbook = await client.GetAsync(Cookbook);
        var draft = new
        {
            recipes = new[] { Recipe("Rice", "rice") },
            meals = new[] { new { day = "2028-02-29", name = "Rice", portions = 4 } },
            addToGroceries = new { revision = cookbook.Headers.GetValues("X-Grocery-Revision").Single(), names = new[] { "One more" } },
        };

        // Act
        using HttpResponseMessage saved = await Write(client, cookbook.Headers.ETag?.Tag ?? "", draft);
        string items = await client.GetStringAsync(Groceries);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(seeded.StatusCode, Is.EqualTo(HttpStatusCode.NoContent), "A list of 1000 groceries should still be accepted.");
            Assert.That(tooMany.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "The grocery list cannot grow past 1000 items.");
            Assert.That(saved.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "A recipe save should not add a grocery past the list limit.");
            Assert.That(items, Does.Not.Contain("One more"), "The rejected addition should leave the existing groceries in place.");
            Assert.That(GroceryList.Acceptable(Enumerable.Repeat("Eggs", 1001).ToArray()), Is.False, "More than 1000 additions are refused before they are stored.");
        }
    }

    [Test]
    public void GroceryAdditionsReopenPurchasedItemsAndRejectUnsafeNames()
    {
        // Arrange
        GroceryItem[] current = [new("Milk", true), new("Bread", false)];
        string tooLong = new('a', 241);

        // Act
        GroceryItem[] merged = GroceryList.Merge(current, [" milk ", "", "Bread", "Eggs", "eggs"]);
        bool blank = GroceryList.Acceptable([" ", "Eggs"]);
        bool control = GroceryList.Acceptable(["Egg\u0001s"]);
        bool oversized = GroceryList.Acceptable([tooLong]);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(merged, Is.EqualTo(new GroceryItem[] { new("Milk", false), new("Bread", false), new("Eggs", false) }),
                "Adding a purchased item should reopen the original name without duplicating it.");
            Assert.That(blank, Is.True, "Blank lines in a pasted addition should be ignored.");
            Assert.That(control, Is.False, "Grocery names cannot contain control characters.");
            Assert.That(oversized, Is.False, "Grocery names stay within 240 characters.");
        }
    }

    private static object RiceCookbook(bool favorite, int portions = 4, bool shop = false, string? groceryRevision = null)
    {
        object[] recipes = [Recipe("Rice", "2 cups rice\n½ cup beans\n1 1/2 cups stock\nsalt", favorite, "data:image/jpeg;base64," + SyntheticPhoto)];
        object[] meals =
        [
            new { day = "2028-02-29", name = "Rice", portions },
            new { day = "2028-03-01", name = "Takeout", portions = (int?)null },
        ];
        object? addToGroceries = shop ? new { revision = groceryRevision, recipe = "Rice", day = "2028-02-29" } : null;
        return new { recipes, meals, addToGroceries };
    }

    private static object Recipe(string name, string ingredients, bool favorite = false, string? photo = null) =>
        new { name, serves = 4, ingredients, method = "Simmer", photo, favorite };

    private static Task<HttpResponseMessage> Write(HttpClient client, string revision, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, Cookbook) { Content = JsonContent.Create(body) };
        request.Headers.TryAddWithoutValidation("If-Match", revision);
        return client.SendAsync(request);
    }

    private static Task<HttpResponseMessage> WriteGroceries(HttpClient client, string revision, GroceryItem[] items)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, Groceries) { Content = JsonContent.Create(items) };
        request.Headers.TryAddWithoutValidation("If-Match", revision);
        return client.SendAsync(request);
    }
}
