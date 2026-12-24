using System.IO;
using System.Text.Json;

namespace SystemTools.Desktop.Services;

/// <summary>
/// Tiny JSON-backed preferences store at
/// %LOCALAPPDATA%\SystemTools\settings.json. One record for the whole app;
/// callers Load, mutate the properties, and Save.
/// </summary>
public sealed class AppSettings
{
    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNameCaseInsensitive = true,
        WriteIndented = true,
    };

    /// <summary>Extra folders the Crash dumps tab walks for *.dmp / *.mdmp / *.hdmp.</summary>
    public List<string> ExtraDumpScanPaths { get; set; } = new();

    /// <summary>Extra symbol folders (PDBs) passed to cdb on every analyze.</summary>
    public List<string> ExtraSymbolPaths { get; set; } = new();

    public static string PathOnDisk { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                     "SystemTools", "settings.json");

    public static AppSettings Load()
    {
        try
        {
            if (!File.Exists(PathOnDisk)) return new AppSettings();
            var json = File.ReadAllText(PathOnDisk);
            return JsonSerializer.Deserialize<AppSettings>(json, Options) ?? new AppSettings();
        }
        catch (Exception)
        {
            // A corrupt settings file shouldn't stop the app from launching.
            return new AppSettings();
        }
    }

    public void Save()
    {
        try
        {
            var dir = Path.GetDirectoryName(PathOnDisk)!;
            Directory.CreateDirectory(dir);
            var json = JsonSerializer.Serialize(this, Options);
            File.WriteAllText(PathOnDisk, json);
        }
        catch (Exception)
        {
            // Non-fatal: settings just won't persist across restarts.
        }
    }
}
