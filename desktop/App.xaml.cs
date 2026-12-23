using System.Windows;
using Microsoft.Win32;

namespace SystemTools.Desktop;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        if (IsSystemInDarkMode())
            SwapTheme("Themes/Dark.xaml");
    }

    /// <summary>
    /// Reads AppsUseLightTheme under Personalize. 0 = dark, 1 = light,
    /// missing = light (early Windows 10 builds).
    /// </summary>
    private static bool IsSystemInDarkMode()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            var v = key?.GetValue("AppsUseLightTheme");
            return v is int i && i == 0;
        }
        catch { return false; }
    }

    /// <summary>
    /// Replace the first merged dictionary (the theme palette) with the given
    /// pack URI target. Controls that use DynamicResource for brush keys pick
    /// up the swap immediately.
    /// </summary>
    private static void SwapTheme(string themeUri)
    {
        var dicts = Current.Resources.MergedDictionaries;
        if (dicts.Count == 0) return;
        dicts[0] = new ResourceDictionary
        {
            Source = new Uri("pack://application:,,,/" + themeUri, UriKind.Absolute),
        };
    }
}
