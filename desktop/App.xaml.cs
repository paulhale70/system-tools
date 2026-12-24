using System.IO;
using System.Windows;
using SystemTools.Desktop.Services;

namespace SystemTools.Desktop;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        // WebView2 defaults its user-data folder to
        // "<process-image-path>.WebView2\EBWebView". When the app runs
        // through dotnet.exe (dotnet run / dotnet exec, or any host app
        // control that routes through a signed host), that resolves to
        // somewhere under C:\Program Files\ which isn't writable by a
        // non-admin user. Pin it under %LOCALAPPDATA% so every WebView2
        // in the app has a writable home.
        var wv2 = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SystemTools", "WebView2");
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", wv2);

        if (SystemBackdrop.IsSystemInDarkMode())
            ApplyTheme(dark: true);
    }

    /// <summary>
    /// Swap the first merged dictionary (the theme palette) between
    /// Light.xaml and Dark.xaml. Controls that use DynamicResource for
    /// brush keys repaint immediately.
    /// </summary>
    public static void ApplyTheme(bool dark)
    {
        var uri = dark ? "Themes/Dark.xaml" : "Themes/Light.xaml";
        var dicts = Current.Resources.MergedDictionaries;
        if (dicts.Count == 0) return;
        dicts[0] = new ResourceDictionary
        {
            Source = new Uri("pack://application:,,,/" + uri, UriKind.Absolute),
        };
    }
}
