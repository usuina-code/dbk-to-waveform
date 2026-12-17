using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class ConverterWindow : Form
{
    private readonly ListBox inputs = new ListBox();
    private readonly TextBox destination = new TextBox();
    private readonly TextBox details = new TextBox();
    private readonly Label status = new Label();
    private readonly Button add = new Button();
    private readonly Button remove = new Button();
    private readonly Button browse = new Button();
    private readonly Button convert = new Button();
    private readonly Button validate = new Button();
    private readonly Button openFolder = new Button();
    private readonly ProgressBar progress = new ProgressBar();
    private readonly string node = FindNode();
    private readonly string cli = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "cli.cjs");
    private bool busy;

    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new ConverterWindow(args));
    }

    private ConverterWindow(string[] args)
    {
        Text = "DBK a Waveform";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(800, 630);
        MinimumSize = new Size(740, 620);
        Font = new Font("Segoe UI", 10);
        BackColor = Color.FromArgb(247, 249, 253);
        ForeColor = Color.FromArgb(25, 36, 55);

        PlaceLabel("DBK a Waveform", 24, 20, 480, 38).Font = new Font(Font, FontStyle.Bold) { };
        Controls[0].Font = new Font("Segoe UI", 21, FontStyle.Bold);
        PlaceLabel("Convierte respaldos de la Korg D3200 en proyectos de Waveform 14.", 26, 64, 670, 26);
        PlaceLabel("Archivos DBK", 26, 107, 230, 25).Font = new Font(Font, FontStyle.Bold);
        PlaceButton(add, "&Añadir archivos…", 442, 101, 162, ChooseInputs, true);
        PlaceButton(remove, "&Quitar selección", 612, 101, 162, delegate
        {
            foreach (var item in inputs.SelectedItems.Cast<string>().ToArray())
                inputs.Items.Remove(item);
            RefreshButtons();
        }, true);

        Place(inputs, 26, 141, 748, 137, AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right);
        inputs.AccessibleName = "Archivos DBK";
        inputs.HorizontalScrollbar = true;
        inputs.IntegralHeight = false;
        inputs.SelectionMode = SelectionMode.MultiExtended;
        inputs.SelectedIndexChanged += delegate { RefreshButtons(); };

        PlaceLabel("Carpeta de destino", 26, 298, 250, 24).Font = new Font(Font, FontStyle.Bold);
        Place(destination, 26, 325, 577, 29, AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right);
        destination.AccessibleName = "Carpeta de destino";
        destination.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Proyectos Waveform");
        destination.TextChanged += delegate { RefreshButtons(); };
        PlaceButton(browse, "&Examinar…", 612, 322, 162, ChooseDestination, true);

        PlaceButton(convert, "&Convertir", 26, 375, 142, async delegate { await RunCli(false); });
        convert.BackColor = Color.FromArgb(28, 79, 156);
        convert.ForeColor = Color.White;
        convert.UseVisualStyleBackColor = false;
        convert.FlatStyle = FlatStyle.Flat;
        PlaceButton(validate, "&Validar", 179, 375, 112, async delegate { await RunCli(true); });
        PlaceButton(openFolder, "A&brir destino", 612, 375, 162, OpenDestination, true);

        Place(progress, 312, 387, 278, 13, AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right);
        progress.Style = ProgressBarStyle.Marquee;
        progress.MarqueeAnimationSpeed = 28;

        PlaceLabel("Resultado", 26, 436, 200, 24).Font = new Font(Font, FontStyle.Bold);
        Place(status, 26, 462, 748, 26, AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right);
        status.Text = "Selecciona al menos un respaldo DBK.";
        Place(details, 26, 492, 748, 112, AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right);
        details.AccessibleName = "Detalle de la conversión";
        details.Multiline = true;
        details.ReadOnly = true;
        details.ScrollBars = ScrollBars.Vertical;
        details.BackColor = Color.White;

        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--output" && i + 1 < args.Length)
                destination.Text = Path.GetFullPath(args[++i]);
            else
                AddInput(args[i]);
        }

        if (node == null)
        {
            status.Text = "No se encontró el motor de conversión.";
            details.Text = "Extrae el ZIP completo y conserva la carpeta runtime junto al ejecutable.";
        }

        FormClosing += delegate(object sender, FormClosingEventArgs e)
        {
            if (!busy) return;
            e.Cancel = true;
            status.Text = "La CLI sigue trabajando. Espera a que termine antes de cerrar.";
        };
        RefreshButtons();
    }

    private void Place(Control control, int x, int y, int width, int height,
        AnchorStyles anchor = AnchorStyles.Top | AnchorStyles.Left)
    {
        control.SetBounds(x, y, width, height);
        control.Anchor = anchor;
        Controls.Add(control);
    }

    private Label PlaceLabel(string text, int x, int y, int width, int height)
    {
        var label = new Label { Text = text };
        Place(label, x, y, width, height);
        return label;
    }

    private void PlaceButton(Button button, string text, int x, int y, int width, EventHandler click, bool onRight = false)
    {
        button.Text = text;
        button.UseVisualStyleBackColor = true;
        Place(button, x, y, width, 36, AnchorStyles.Top | (onRight ? AnchorStyles.Right : AnchorStyles.Left));
        button.Click += click;
    }

    private void ChooseInputs(object sender, EventArgs e)
    {
        using (var dialog = new OpenFileDialog
        {
            Filter = "Respaldos Korg D3200 (*.dbk)|*.dbk",
            Multiselect = true
        })
        {
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            foreach (string file in dialog.FileNames) AddInput(file);
        }
        RefreshButtons();
    }

    private void AddInput(string file)
    {
        if (!string.Equals(Path.GetExtension(file), ".dbk", StringComparison.OrdinalIgnoreCase)) return;
        string fullPath = Path.GetFullPath(file);
        if (!inputs.Items.Cast<string>().Contains(fullPath, StringComparer.OrdinalIgnoreCase))
            inputs.Items.Add(fullPath);
    }

    private void ChooseDestination(object sender, EventArgs e)
    {
        using (var dialog = new FolderBrowserDialog
        {
            Description = "Selecciona la carpeta de destino de los proyectos",
            SelectedPath = Directory.Exists(destination.Text.Trim()) ? destination.Text.Trim() : null
        })
        {
            if (dialog.ShowDialog(this) == DialogResult.OK) destination.Text = dialog.SelectedPath;
        }
    }

    private void OpenDestination(object sender, EventArgs e)
    {
        try
        {
            Process.Start(new ProcessStartInfo(Path.GetFullPath(destination.Text.Trim())) { UseShellExecute = true });
        }
        catch (Exception error)
        {
            status.Text = "No se pudo abrir la carpeta de destino.";
            details.Text = error.Message;
        }
    }

    private void RefreshButtons()
    {
        bool ready = !busy && node != null && inputs.Items.Count > 0 && destination.Text.Trim().Length > 0;
        convert.Enabled = validate.Enabled = ready;
        add.Enabled = browse.Enabled = inputs.Enabled = destination.Enabled = !busy;
        remove.Enabled = !busy && inputs.SelectedItems.Count > 0;
        openFolder.Enabled = !busy && Directory.Exists(destination.Text.Trim());
        progress.Visible = busy;
        if (!busy && node != null && details.TextLength == 0)
            status.Text = inputs.Items.Count == 0
                ? "Selecciona al menos un respaldo DBK."
                : string.Format("Archivos listos: {0}", inputs.Items.Count);
    }

    private async Task RunCli(bool dryRun)
    {
        if (busy) return;
        busy = true;
        RefreshButtons();
        details.Clear();
        status.Text = dryRun ? "Validando respaldos…" : "Convirtiendo respaldos…";
        try
        {
            var args = new List<string> { cli, "--json", "--output", destination.Text.Trim() };
            if (dryRun) args.Add("--dry-run");
            args.Add("--");
            args.AddRange(inputs.Items.Cast<string>());
            var start = new ProcessStartInfo
            {
                FileName = node,
                Arguments = string.Join(" ", args.Select(QuoteArgument)),
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            using (var process = Process.Start(start))
            {
                var stdout = process.StandardOutput.ReadToEndAsync();
                var stderr = process.StandardError.ReadToEndAsync();
                await Task.WhenAll(stdout, stderr);
                await Task.Run((Action)process.WaitForExit);
                if (string.IsNullOrWhiteSpace(stdout.Result))
                    throw new InvalidOperationException("La CLI terminó con código " + process.ExitCode + ". " + stderr.Result.Trim());

                var report = new JavaScriptSerializer().Deserialize<CliReport>(stdout.Result);
                if (report == null || report.results == null || report.errors == null)
                    throw new InvalidOperationException("La CLI devolvió un resultado inesperado.");

                string action = dryRun ? "Validado: " : "Creado: ";
                var successes = report.results.Select(item => action + item.project + " (" + item.tracks + " pistas)");
                var errors = report.errors.Select(item => "Error en " + Path.GetFileName(item.input) + ": " + item.error);
                details.Lines = successes.Concat(errors).ToArray();
                status.Text = string.Format("{0}: {1} · Errores: {2}",
                    dryRun ? "Validados" : "Convertidos", report.results.Length, report.errors.Length);
            }
        }
        catch (Exception error)
        {
            status.Text = "No se pudo completar la operación.";
            details.Text = error.Message;
        }
        finally
        {
            busy = false;
            RefreshButtons();
        }
    }

    private static string QuoteArgument(string value)
    {
        // On Windows, escape quotes and double backslashes immediately before them or the closing quote.
        string escaped = Regex.Replace(value, "(\\\\*)\"", "$1$1\\\"");
        escaped = Regex.Replace(escaped, "(\\\\+)$", "$1$1");
        return "\"" + escaped + "\"";
    }

    private static string FindNode()
    {
        string bundled = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime", "node.exe");
        if (File.Exists(bundled)) return bundled;

        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string entry in path.Split(Path.PathSeparator))
        {
            string folder = entry.Trim().Trim('"');
            if (!Path.IsPathRooted(folder) || folder.IndexOfAny(Path.GetInvalidPathChars()) >= 0) continue;
            string candidate = Path.Combine(folder, "node.exe");
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }

    public sealed class CliReport
    {
        public CliResult[] results { get; set; }
        public CliError[] errors { get; set; }
    }

    public sealed class CliResult
    {
        public string project { get; set; }
        public int tracks { get; set; }
    }

    public sealed class CliError
    {
        public string input { get; set; }
        public string error { get; set; }
    }
}
