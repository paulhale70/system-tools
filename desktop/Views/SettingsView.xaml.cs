using System.Windows;
using System.Windows.Controls;
using Microsoft.Win32;
using SystemTools.Desktop.ViewModels;

namespace SystemTools.Desktop.Views;

public partial class SettingsView : UserControl
{
    public SettingsView() => InitializeComponent();

    private SettingsViewModel? Vm => (DataContext as MainViewModel)?.Settings;

    private void OnApplyScheduleClick(object sender, RoutedEventArgs e) => Vm?.ApplySchedule();
    private async void OnCheckUpdatesClick(object sender, RoutedEventArgs e)
    {
        if (Vm is not null) await Vm.CheckUpdatesAsync();
    }
    private void OnOpenReleaseClick(object sender, RoutedEventArgs e) => Vm?.OpenReleasePage();

    private void OnAddScanPathClick(object sender, RoutedEventArgs e)
    {
        var folder = PickFolder("Add folder to scan for crash dumps");
        if (folder is not null) Vm?.AddExtraDumpScanPath(folder);
    }

    private void OnRemoveScanPathClick(object sender, RoutedEventArgs e)
    {
        if (Vm is null || ScanPathsList.SelectedItem is not string path) return;
        Vm.RemoveExtraDumpScanPath(path);
    }

    private void OnAddSymbolPathClick(object sender, RoutedEventArgs e)
    {
        var folder = PickFolder("Add folder with symbol (.pdb) files");
        if (folder is not null) Vm?.AddExtraSymbolPath(folder);
    }

    private void OnRemoveSymbolPathClick(object sender, RoutedEventArgs e)
    {
        if (Vm is null || SymbolPathsList.SelectedItem is not string path) return;
        Vm.RemoveExtraSymbolPath(path);
    }

    private string? PickFolder(string title)
    {
        var dlg = new OpenFolderDialog { Title = title };
        return dlg.ShowDialog(Window.GetWindow(this)) == true ? dlg.FolderName : null;
    }
}
