namespace HomeOS.Tests;

internal static class ConventionSources
{
    internal static string FindRoot()
    {
        DirectoryInfo? current = new(AppContext.BaseDirectory);
        while (current is not null)
        {
            if (File.Exists(Path.Combine(current.FullName, "HomeOS.slnx"))) return current.FullName;
            current = current.Parent;
        }

        throw new DirectoryNotFoundException("The convention gate could not locate HomeOS.slnx.");
    }

    internal static string[] FindCSharp(string root, string folder)
    {
        string source = Path.Combine(root, folder);
        return Directory.EnumerateFiles(source, "*.cs", SearchOption.AllDirectories)
            .Where(path => !Path.GetRelativePath(source, path).Split(Path.DirectorySeparatorChar)
                .Any(segment => segment is "bin" or "obj" or "Migrations"))
            .Order(StringComparer.Ordinal)
            .ToArray();
    }
}
