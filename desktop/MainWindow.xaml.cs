using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using SystemTools.Desktop.Services;
using SystemTools.Desktop.ViewModels;

namespace SystemTools.Desktop;

public partial class MainWindow : Window
{
    private const int WM_SETTINGCHANGE = 0x001A;

    public MainWindow() => InitializeComponent();

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        // On Windows 11 22H2+ the title bar picks up Mica and dark-mode chrome;
        // on older builds the DWM attributes are no-ops.
        SystemBackdrop.Apply(this);

        // Listen for Windows theme changes so the palette and title bar
        // follow Settings -> Personalization -> Colors without a restart.
        if (PresentationSource.FromVisual(this) is HwndSource src)
            src.AddHook(OnWndProc);
    }

    private IntPtr OnWndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg == WM_SETTINGCHANGE && lParam != IntPtr.Zero)
        {
            // Windows broadcasts WM_SETTINGCHANGE for every kind of setting change;
            // the one we care about carries the string "ImmersiveColorSet".
            var setting = Marshal.PtrToStringUni(lParam);
            if (setting == "ImmersiveColorSet")
            {
                var dark = SystemBackdrop.IsSystemInDarkMode();
                App.ApplyTheme(dark);
                SystemBackdrop.Apply(this, dark);
            }
        }
        return IntPtr.Zero;
    }

    private MainViewModel? Vm => DataContext as MainViewModel;

    private void OnNavRun(object sender, RoutedEventArgs e)       { if (Vm is not null) Vm.SelectedTab = NavTab.Run; }
    private void OnNavDashboard(object sender, RoutedEventArgs e) { if (Vm is not null) Vm.SelectedTab = NavTab.Dashboard; }
    private void OnNavDiff(object sender, RoutedEventArgs e)      { if (Vm is not null) Vm.SelectedTab = NavTab.Diff; }
    private void OnNavDumps(object sender, RoutedEventArgs e)     { if (Vm is not null) Vm.SelectedTab = NavTab.Dumps; }
    private void OnNavPlugins(object sender, RoutedEventArgs e)   { if (Vm is not null) Vm.SelectedTab = NavTab.Plugins; }
    private void OnNavSettings(object sender, RoutedEventArgs e)  { if (Vm is not null) Vm.SelectedTab = NavTab.Settings; }
}
