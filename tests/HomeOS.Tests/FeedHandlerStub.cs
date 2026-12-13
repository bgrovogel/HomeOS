using System.Net;
using System.Text;

namespace HomeOS.Tests;

internal sealed class FeedHandlerStub : HttpMessageHandler
{
    public TaskCompletionSource<Uri> Contacted { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Contacted.TrySetResult(request.RequestUri!);
        var result = new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR", Encoding.UTF8, "text/calendar")
        };
        return Task.FromResult(result);
    }
}
