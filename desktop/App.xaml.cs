using System.Windows;
using SystemTools.Desktop.Services;

namespace SystemTools.Desktop;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        if (SystemBackdrop.IsSystemInDarkMode())
            SwapTheme("Themes/Dark.xaml");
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
