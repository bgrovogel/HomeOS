using Microsoft.AspNetCore.Hosting;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HomeOS.Tests;

[TestFixture]
public sealed class OpenApiTests
{
    private static readonly Uri Document = new("/openapi/v1.json", UriKind.Relative);
    private static readonly Uri Swagger = new("/swagger/index.html", UriKind.Relative);

    [Test]
    public async Task PreviewExposesGeneratedCalendarContractAndSwaggerUi()
    {
        // Arrange
        await using IsolatedHost app = new();
        using HttpClient client = app.CreateClient();

        // Act
        using HttpResponseMessage document = await client.GetAsync(Document);
        using HttpResponseMessage swagger = await client.GetAsync(Swagger);

        // Assert
        Assert.That(document.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The preview must publish its machine-readable API contract.");
        using JsonDocument? contract = await document.Content.ReadFromJsonAsync<JsonDocument>();
        string ui = await swagger.Content.ReadAsStringAsync();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(contract!.RootElement.GetProperty("paths").TryGetProperty("/api/v1/calendar/window", out _), Is.True,
                "The generated API contract must include calendar window requests.");
            JsonElement schema = contract.RootElement.GetProperty("components").GetProperty("schemas").GetProperty("CalendarWindow");
            Assert.That(schema.GetProperty("description").GetString(), Does.Contain("Inclusive local calendar days"),
                "The OpenAPI schema must include its C# XML documentation.");
            Assert.That(swagger.StatusCode, Is.EqualTo(HttpStatusCode.OK), "The preview must serve Swagger UI.");
            Assert.That(ui, Does.Contain("Swagger UI"), "The Swagger route must serve the interactive reference.");
        }
    }

    [TestCase("Development", "Production")]
    [TestCase("Cloud", "Development")]
    public async Task DocumentationRequiresTheIsolatedDevelopmentPreview(string profile, string environment)
    {
        // Arrange
        await using IsolatedHost app = new(profile);
        using Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> host = app.WithWebHostBuilder(builder => builder.UseEnvironment(environment));
        using HttpClient client = host.CreateClient();

        // Act
        using HttpResponseMessage document = await client.GetAsync(Document);
        using HttpResponseMessage swagger = await client.GetAsync(Swagger);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(document.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Other deployments must keep the API contract route disabled.");
            Assert.That(swagger.StatusCode, Is.EqualTo(HttpStatusCode.NotFound), "Other deployments must keep the interactive documentation route disabled.");
        }
    }
}
