namespace HomeOS.Api;

internal sealed class HouseholdWriteGate : IDisposable
{
    private readonly SemaphoreSlim gate = new(1, 1);

    internal static RouteGroupBuilder SerializeWrites(RouteGroupBuilder routes) =>
        routes.AddEndpointFilter(async (context, next) =>
        {
            if (HttpMethods.IsGet(context.HttpContext.Request.Method)) return await next(context);
            HouseholdWriteGate writes = context.HttpContext.RequestServices.GetRequiredService<HouseholdWriteGate>();
            await writes.gate.WaitAsync(context.HttpContext.RequestAborted);
            try { return await next(context); }
            finally { writes.gate.Release(); }
        });

    public void Dispose() => gate.Dispose();
}
