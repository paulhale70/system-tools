using System;
using System.Windows;
using SystemTools.Desktop.Services;
using SystemTools.Desktop.ViewModels;

namespace SystemTools.Desktop;

public partial class MainWindow : Window
{
    public MainWindow() => InitializeComponent();

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        // On Windows 11 22H2+ the title bar picks up Mica and dark-mode chrome;
        // on older builds the DWM attributes are no-ops.
        SystemBackdrop.Apply(this);
    }

    private MainViewModel? Vm => DataContext as MainViewModel;

    private void OnNavRun(object sender, RoutedEventArgs e)       { if (Vm is not null) Vm.SelectedTab = NavTab.Run; }
    private void OnNavDashboard(object sender, RoutedEventArgs e) { if (Vm is not null) Vm.SelectedTab = NavTab.Dashboard; }
    private void OnNavDiff(object sender, RoutedEventArgs e)      { if (Vm is not null) Vm.SelectedTab = NavTab.Diff; }
    private void OnNavDumps(object sender, RoutedEventArgs e)     { if (Vm is not null) Vm.SelectedTab = NavTab.Dumps; }
    private void OnNavPlugins(object sender, RoutedEventArgs e)   { if (Vm is not null) Vm.SelectedTab = NavTab.Plugins; }
    private void OnNavSettings(object sender, RoutedEventArgs e)  { if (Vm is not null) Vm.SelectedTab = NavTab.Settings; }
}
