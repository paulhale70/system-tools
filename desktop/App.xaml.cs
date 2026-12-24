using System.Windows;
using SystemTools.Desktop.Services;

namespace SystemTools.Desktop;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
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
