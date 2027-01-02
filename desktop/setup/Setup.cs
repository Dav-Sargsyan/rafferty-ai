// Окно установки, обновления и удаления Rafferty AI. Собирается компилятором, который есть в каждой Windows.
// Внутри лежит обычный установщик Inno Setup: он работает невидимо, а это окно показывает ход.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using System.Windows.Threading;
using Microsoft.Win32;
using IO = System.IO.Path;

[assembly: AssemblyTitle("Rafferty AI")]
[assembly: AssemblyProduct("Rafferty AI")]
[assembly: AssemblyCompany("Rafferty AI")]

static class Program {
  const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E0C4B1C-6E6B-4B1E-9B53-6E1C7B0F3A52}_is1";
  const string Exe = "Rafferty AI.exe";
  static string temp;
  static string version;

  [STAThread]
  static int Main(string[] args) {
    version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
    english = English(args); Preview = Has(args, "/PREVIEW");
    bool payload = Assembly.GetExecutingAssembly().GetManifestResourceNames().Contains("engine");
    try {
      if (!payload) return Uninstall(args);
      // Без окна: так ставятся обновления при закрытии программы
      if (Has(args, "/VERYSILENT")) return RunEngine(string.Join(" ", args.Select(Quote)), null);
      new Ui().Install(Has(args, "/SILENT"), args);
      return Ui.Code;
    } finally { Clean(); }
  }

  // Тот же порядок, что в самой программе (lang.mjs): выбор человека, потом прежние данные на русском, потом язык Windows
  static bool english;
  // /PREVIEW показывает окно для снимков: ничего не ставит, не удаляет и не забирает клавиатуру
  public static bool Preview;
  static void Pretend(Action<double> progress) { for (int i = 0; i <= 40; i++) { Thread.Sleep(75); if (progress != null) progress(i / 40.0); } }
  public static string T(string ru, string en) { return english ? en : ru; }
  static bool English(string[] args) {
    var given = args.FirstOrDefault(a => a.StartsWith("/UILANG=", StringComparison.OrdinalIgnoreCase));
    if (given != null) return given.EndsWith("en", StringComparison.OrdinalIgnoreCase);
    string data = IO.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Rafferty AI", "data");
    try { string saved = File.ReadAllText(IO.Combine(data, "lang.json")); if (saved.Contains("\"en\"")) return true; if (saved.Contains("\"ru\"")) return false; } catch (Exception) { }
    if (File.Exists(IO.Combine(data, "keys.json")) || File.Exists(IO.Combine(data, "usage.json")) || Directory.Exists(IO.Combine(data, "chats"))) return false;
    return CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "ru";
  }

  public static bool Has(string[] args, string name) { return args.Any(a => a.Equals(name, StringComparison.OrdinalIgnoreCase)); }
  public static string Quote(string a) { return a.Contains(" ") && !a.Contains("\"") ? "\"" + a + "\"" : a; }
  public static string Version { get { return version; } }
  public static string Installed {
    get { using (var k = Registry.CurrentUser.OpenSubKey(Key)) { var d = k == null ? null : k.GetValue("InstallLocation") as string; return d != null && File.Exists(IO.Combine(d, Exe)) ? d.TrimEnd('\\') : null; } }
  }
  public static string ExeIn(string dir) { return IO.Combine(dir, Exe); }

  public static int RunEngine(string arguments, Action<double> progress) {
    if (Preview) { Pretend(progress); return 0; }
    temp = IO.Combine(IO.GetTempPath(), "rafferty-" + Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(temp);
    string engine = IO.Combine(temp, "engine.exe");
    string mark = IO.Combine(temp, "progress.txt");
    using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream("engine"))
    using (var to = File.Create(engine)) {
      var buf = new byte[1 << 20]; int n; long done = 0;
      while ((n = from.Read(buf, 0, buf.Length)) > 0) { to.Write(buf, 0, n); done += n; if (progress != null) progress(0.12 * done / from.Length); }
    }
    using (var p = Process.Start(new ProcessStartInfo(engine, arguments + " \"/PROGRESS=" + mark + "\"") { UseShellExecute = false })) {
      while (!p.WaitForExit(120)) {
        if (progress == null) continue;
        try { int v; if (int.TryParse(File.ReadAllText(mark).Trim(), out v)) progress(0.12 + 0.88 * v / 100); } catch (IOException) { } catch (UnauthorizedAccessException) { }
      }
      return p.ExitCode;
    }
  }
  static void Clean() { try { if (temp != null) Directory.Delete(temp, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

  static int Uninstall(string[] args) {
    string self = Assembly.GetExecutingAssembly().Location;
    if (Preview) { new Ui().Remove(IO.GetDirectoryName(self)); return Ui.Code; }
    int at = Array.IndexOf(args, "/from");
    if (at < 0) {
      // Папка программы будет удалена вместе с этим файлом, поэтому работаем из копии
      string copy = IO.Combine(IO.GetTempPath(), "rafferty-remove-" + Guid.NewGuid().ToString("N") + ".exe");
      File.Copy(self, copy);
      Process.Start(new ProcessStartInfo(copy, "/from \"" + IO.GetDirectoryName(self) + "\"") { UseShellExecute = false });
      return 0;
    }
    string dir = args[at + 1];
    new Ui().Remove(dir);
    // Копия стирает себя сама, когда закроется
    Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del \"" + self + "\"") { UseShellExecute = false, CreateNoWindow = true });
    return Ui.Code;
  }
  public static void RunUninstaller(string dir, bool wipe) {
    if (Preview) { Pretend(null); return; }
    foreach (var p in Process.GetProcessesByName(IO.GetFileNameWithoutExtension(Exe))) {
      try { if (string.Equals(p.MainModule.FileName, ExeIn(dir), StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch (Exception) { }
    }
    string un = IO.Combine(dir, "unins000.exe");
    if (!File.Exists(un)) throw new Exception(Program.T("Не нашёлся файл удаления. Установите программу ещё раз и повторите.", "The uninstall file is missing. Install the app again and retry."));
    using (var p = Process.Start(new ProcessStartInfo(un, "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /WIPE=" + (wipe ? 1 : 0)) { UseShellExecute = false })) p.WaitForExit();
    for (int i = 0; i < 240 && (File.Exists(un) || File.Exists(ExeIn(dir))); i++) Thread.Sleep(250);
    if (File.Exists(ExeIn(dir))) throw new Exception(Program.T("Часть файлов занята другой программой. Перезагрузите компьютер и повторите.", "Some files are in use by another app. Restart your computer and try again."));
  }
}

class Ui {
  public static int Code = 0;
  Window w; Grid stage, clip; Ellipse ring; TextBlock head, sub, foot, folder; Button go, tune, shut; FrameworkElement actions, options; CheckBox opt;
  double shown, target; bool busy; DispatcherTimer pulse, tips; int tip;
  Action onGo;
  T Get<T>(string name) where T : class { return w.FindName(name) as T; }

  static readonly Lazy<string[]> AllTips = new Lazy<string[]>(() => new[] {
    Program.T("Сильнейшие модели складываются в одну очередь", "The strongest models line up in one queue"),
    Program.T("«Авто» сам выбирает, кто ответит лучше", "Auto picks whichever model answers best"),
    Program.T("Агенты пишут код и помогают на компьютере", "Agents write code and help on your computer"),
    Program.T("Картинки рисуются прямо в чате", "Draw images right in the chat"),
    Program.T("Модели можно скачать и работать без интернета", "Download models and work offline"),
  });
  static string[] Tips { get { return AllTips.Value; } }

  void Build() {
    var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
    using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("window")) w = (Window)XamlReader.Load(s);
    w.ShowActivated = !Program.Preview;
    stage = Get<Grid>("Stage"); clip = Get<Grid>("Clip"); ring = Get<Ellipse>("Ring"); head = Get<TextBlock>("Head"); sub = Get<TextBlock>("Sub"); foot = Get<TextBlock>("Foot"); folder = Get<TextBlock>("Folder");
    go = Get<Button>("Go"); tune = Get<Button>("Tune"); shut = Get<Button>("Shut"); actions = Get<FrameworkElement>("Actions"); options = Get<FrameworkElement>("Options"); opt = Get<CheckBox>("Opt");
    tune.Content = Program.T("Настроить", "Options"); Get<TextBlock>("FolderLabel").Text = Program.T("Папка", "Folder"); Get<Button>("Pick").Content = Program.T("Изменить", "Change"); opt.Content = Program.T("Значок на рабочем столе", "Desktop shortcut");
    Get<Button>("Min").ToolTip = Program.T("Свернуть", "Minimize"); shut.ToolTip = Program.T("Закрыть", "Close");
    clip.SizeChanged += (a, b) => clip.Clip = new RectangleGeometry(new Rect(0, 0, clip.ActualWidth, clip.ActualHeight), 26, 26);
    clip.MouseLeftButtonDown += (a, b) => { if (b.ButtonState == MouseButtonState.Pressed) w.DragMove(); };
    Get<Button>("Min").Click += (a, b) => w.WindowState = WindowState.Minimized;
    shut.Click += (a, b) => Leave();
    w.KeyDown += (a, b) => { if (b.Key == Key.Escape) Leave(); };
    w.Closing += (a, b) => { if (busy) b.Cancel = true; };
    w.Closed += (a, b) => app.Shutdown();
    go.Click += (a, b) => onGo();
    w.Loaded += (a, b) => Enter();
    pulse = new DispatcherTimer(DispatcherPriority.Render) { Interval = TimeSpan.FromMilliseconds(16) };
    pulse.Tick += (a, b) => { shown += (target - shown) * 0.07; Arc(shown); };
  }
  void Leave() {
    if (busy) return;
    var t = Anim(1, 0, 0.18);
    t.Completed += (a, b) => w.Close();
    stage.BeginAnimation(UIElement.OpacityProperty, t);
  }

  // ---------- движение ----------
  static DoubleAnimation Anim(double? from, double to, double sec, double delay = 0, IEasingFunction ease = null) {
    return new DoubleAnimation { From = from, To = to, Duration = TimeSpan.FromSeconds(sec), BeginTime = TimeSpan.FromSeconds(delay), EasingFunction = ease ?? new CubicEase { EasingMode = EasingMode.EaseOut } };
  }
  static void Drift(TranslateTransform t, double x, double y, double sec) {
    foreach (var p in new[] { new { P = TranslateTransform.XProperty, V = x, S = sec }, new { P = TranslateTransform.YProperty, V = y, S = sec * 1.3 } })
      t.BeginAnimation(p.P, new DoubleAnimation(0, p.V, TimeSpan.FromSeconds(p.S)) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } });
  }
  static void Stroke(System.Windows.Shapes.Path p, double len, double delay, double sec) {
    p.StrokeDashArray = new DoubleCollection { len, len };
    p.BeginAnimation(Shape.StrokeDashOffsetProperty, Anim(len, 0, sec, delay, new CubicEase { EasingMode = EasingMode.EaseInOut }));
    p.BeginAnimation(UIElement.OpacityProperty, Anim(0, 1, 0.05, delay));
    p.Opacity = 0;
  }
  static void Rise(FrameworkElement e, double delay) {
    var t = new TranslateTransform(0, 22);
    e.RenderTransform = t;
    e.Opacity = 0;
    e.BeginAnimation(UIElement.OpacityProperty, Anim(0, 1, 0.5, delay));
    t.BeginAnimation(TranslateTransform.YProperty, Anim(22, 0, 0.6, delay));
  }
  static void Pop(ScaleTransform s, double from, double to, double sec, double delay) {
    var ease = new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = 0.7 };
    s.BeginAnimation(ScaleTransform.ScaleXProperty, Anim(from, to, sec, delay, ease));
    s.BeginAnimation(ScaleTransform.ScaleYProperty, Anim(from, to, sec, delay, ease));
  }
  void Enter() {
    stage.BeginAnimation(UIElement.OpacityProperty, Anim(0, 1, 0.3));
    Pop(Get<ScaleTransform>("StageScale"), 0.95, 1, 0.45, 0);
    Drift(Get<TranslateTransform>("Blob1"), 130, 90, 7);
    Drift(Get<TranslateTransform>("Blob2"), -150, -80, 8.5);
    Drift(Get<TranslateTransform>("Blob3"), 140, -110, 10);
    Pop(Get<ScaleTransform>("LogoScale"), 0.6, 1, 0.6, 0.05);
    Stroke(Get<System.Windows.Shapes.Path>("R1"), 20, 0.25, 0.75);
    Stroke(Get<System.Windows.Shapes.Path>("R2"), 6, 0.85, 0.3);
    Pop(Get<ScaleTransform>("DotScale"), 0, 1, 0.45, 1.05);
    Rise(head, 0.2); Rise(sub, 0.3); Rise(actions, 0.4); // Enter и так нажимает главную кнопку
  }
  void Say(TextBlock t, string text, double delay = 0) {
    var hide = Anim(null, 0, 0.16, delay);
    hide.Completed += (a, b) => { t.Text = text; t.BeginAnimation(UIElement.OpacityProperty, Anim(0, 1, 0.3)); };
    t.BeginAnimation(UIElement.OpacityProperty, hide);
  }
  void Hide(FrameworkElement e, Action then = null) {
    e.IsHitTestVisible = false;
    var a1 = Anim(null, 0, 0.2);
    a1.Completed += (a, b) => { e.Visibility = Visibility.Collapsed; e.IsHitTestVisible = true; if (then != null) then(); };
    e.BeginAnimation(UIElement.OpacityProperty, a1);
  }
  void Arc(double v) {
    double unit = Math.PI * (ring.ActualWidth - ring.StrokeThickness) / ring.StrokeThickness;
    ring.StrokeDashArray = new DoubleCollection { Math.Max(0.001, Math.Min(1, v)) * unit, unit * 2 };
  }
  // Когда открыты настройки, пустое место вокруг логотипа убираем
  void Tight(bool on = true) { ((FrameworkElement)Get<FrameworkElement>("Logo").Parent).BeginAnimation(FrameworkElement.MarginProperty, new ThicknessAnimation(new Thickness(0, on ? -20 : 0, 0, on ? -26 : 0), TimeSpan.FromSeconds(0.35)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } }); }
  void StartRing() {
    shown = target = 0; Arc(0);
    ring.BeginAnimation(UIElement.OpacityProperty, Anim(0, 1, 0.4));
    Get<Ellipse>("RingBack").BeginAnimation(UIElement.OpacityProperty, Anim(0, 1, 0.4));
    // У искры четыре луча: четверть оборота возвращает её в то же положение
    var turn = new DoubleAnimation(0, 90, TimeSpan.FromSeconds(1.4)) { RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } };
    Get<RotateTransform>("DotTurn").BeginAnimation(RotateTransform.AngleProperty, turn);
    pulse.Start();
  }
  void Work(bool on) { busy = on; shut.IsEnabled = !on; shut.BeginAnimation(UIElement.OpacityProperty, Anim(null, on ? 0.25 : 1, 0.2)); }
  void Finish(string title, string text, string button, Action then) {
    target = 1;
    if (tips != null) tips.Stop();
    Work(false);
    Get<RotateTransform>("DotTurn").BeginAnimation(RotateTransform.AngleProperty, null);
    Pop(Get<ScaleTransform>("BadgeScale"), 0, 1, 0.5, 0.35);
    Say(head, title); Say(sub, text); Say(foot, "");
    go.Content = button; onGo = then; tune.Visibility = Visibility.Collapsed;
    actions.Visibility = Visibility.Visible; actions.Margin = new Thickness(0); Rise(actions, 0.35);
  }
  void Fail(string text, Action again) {
    if (tips != null) tips.Stop();
    pulse.Stop(); Work(false); Code = 1;
    ring.BeginAnimation(UIElement.OpacityProperty, Anim(null, 0, 0.3));
    Get<Ellipse>("RingBack").BeginAnimation(UIElement.OpacityProperty, Anim(null, 0, 0.3));
    Say(head, Program.T("Не получилось", "That didn’t work")); Say(sub, text); Say(foot, "");
    go.Content = Program.T("Попробовать снова", "Try again"); onGo = again; tune.Visibility = Visibility.Collapsed;
    actions.Visibility = Visibility.Visible; Rise(actions, 0.1);
  }

  // ---------- установка и обновление ----------
  public void Install(bool update, string[] args) {
    Build();
    string was = Program.Installed;
    string dir = was ?? IO.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Rafferty AI");
    var given = args.FirstOrDefault(a => a.StartsWith("/DIR=", StringComparison.OrdinalIgnoreCase));
    if (given != null) dir = given.Substring(5).Trim('"');
    folder.Text = dir;
    head.Text = "Rafferty AI";
    sub.Text = Program.T("Сильные ИИ в одном окне:\nчат, картинки, агенты и модели без интернета", "The strongest AIs in one window:\nchat, images, agents and offline models");
    go.Content = was == null ? Program.T("Установить", "Install") : Program.T("Обновить", "Update");
    foot.Text = Program.T("Версия ", "Version ") + Program.Version + Program.T(", займёт около 320 МБ", ", takes about 320 MB");
    if (was != null) { opt.IsChecked = File.Exists(IO.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Rafferty AI.lnk")); }
    tune.Click += (a, b) => Hide(actions, () => {
      tune.Visibility = Visibility.Collapsed;
      foot.Visibility = Visibility.Collapsed; Tight();
      options.Visibility = Visibility.Visible; Rise(options, 0);
      actions.Visibility = Visibility.Visible;
      ((Grid)actions.Parent).RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); ((Grid)actions.Parent).RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
      Grid.SetRow(actions, 1); actions.Margin = new Thickness(0, 18, 0, 0); Rise(actions, 0.08);
    });
    Get<Button>("Pick").Click += (a, b) => {
      string f = FolderDialog.Show(new WindowInteropHelper(w).Handle);
      if (f == null) return;
      if (!f.TrimEnd('\\').EndsWith("Rafferty AI", StringComparison.OrdinalIgnoreCase)) f = IO.Combine(f, "Rafferty AI");
      folder.Text = f;
    };
    Action run = null;
    run = () => {
      string to = folder.Text;
      string bad = Unusable(to);
      if (bad != null) { Say(sub, bad); if (tune.Visibility == Visibility.Visible) tune.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent)); return; }
      Work(true);
      options.Visibility = Visibility.Collapsed;
      Tight(false);
      Hide(actions);
      Say(head, was == null ? Program.T("Устанавливаем", "Installing") : Program.T("Обновляем", "Updating"));
      Say(sub, update ? Program.T("Чаты и ключи останутся на месте", "Your chats and keys stay where they are") : Tips[0]);
      Say(foot, "");
      StartRing();
      if (!update) {
        tips = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.6) };
        tips.Tick += (a, b) => Say(sub, Tips[++tip % Tips.Length]);
        tips.Start();
      }
      string line = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /LANG=" + Program.T("ru", "en") + " /DIR=\"" + to + "\"";
      if (!update) line += opt.IsChecked == true ? " /TASKS=\"desktopicon\"" : " /TASKS=\"\"";
      var ui = Dispatcher.CurrentDispatcher;
      Task.Factory.StartNew(() => Program.RunEngine(line, v => ui.BeginInvoke(new Action(() => target = v)))).ContinueWith(t => ui.BeginInvoke(new Action(() => {
        if (t.IsFaulted) { var e = t.Exception.GetBaseException(); Fail(e is IOException ? Program.T("Не хватает места на диске или нет доступа к временной папке.", "There isn’t enough disk space, or the temporary folder can’t be used.") : e.Message, run); return; }
        if (!Program.Preview && (t.Result != 0 || !File.Exists(Program.ExeIn(to)))) { Fail(Program.T("Файлы не удалось записать. Закройте Rafferty AI, если она открыта, и проверьте свободное место.", "The files couldn’t be written. Close Rafferty AI if it’s open and check your free space."), run); return; }
        Code = 0;
        Action open = () => { if (!Program.Preview) Process.Start(new ProcessStartInfo(Program.ExeIn(to)) { UseShellExecute = false, WorkingDirectory = to }); Leave(); };
        if (update) { target = 1; Work(false); if (args.Any(a => a.Equals("/RELAUNCH=1", StringComparison.OrdinalIgnoreCase))) open(); else Leave(); return; }
        Finish(Program.T("Готово", "All set"), Program.T("Rafferty AI установлена и ждёт первого вопроса", "Rafferty AI is installed and ready for your first question"), Program.T("Открыть", "Open"), open);
      })));
    };
    onGo = run;
    if (update) { actions.Visibility = Visibility.Collapsed; w.Loaded += (a, b) => run(); }
    Application.Current.Run(w);
  }
  static string Unusable(string dir) {
    try {
      string up = dir;
      while (!Directory.Exists(up)) { up = IO.GetDirectoryName(up); if (up == null) return Program.T("Такого диска нет. Выберите другую папку.", "There’s no such drive. Choose another folder."); }
      string probe = IO.Combine(up, "rafferty-" + Guid.NewGuid().ToString("N"));
      File.WriteAllText(probe, ""); File.Delete(probe);
      if (new DriveInfo(IO.GetPathRoot(up)).AvailableFreeSpace < 600L << 20) return Program.T("На этом диске меньше 600 МБ свободного места.", "This drive has less than 600 MB of free space.");
      return null;
    } catch (UnauthorizedAccessException) { return Program.T("В эту папку нельзя записывать без прав администратора. Выберите другую.", "This folder needs administrator rights. Choose another one."); } catch (Exception) { return Program.T("Эта папка не подходит. Выберите другую.", "This folder won’t work. Choose another one."); }
  }

  // ---------- удаление ----------
  public void Remove(string dir) {
    Build();
    head.Text = Program.T("Удалить Rafferty AI?", "Uninstall Rafferty AI?");
    head.FontSize = 34;
    sub.Text = Program.T("Если программа открыта, она закроется", "If the app is open, it will close");
    go.Content = Program.T("Удалить", "Uninstall");
    tune.Content = Program.T("Оставить", "Keep it");
    tune.Click += (a, b) => Leave();
    Get<FrameworkElement>("FolderRow").Visibility = Visibility.Collapsed;
    opt.IsChecked = false;
    opt.Content = Program.T("Стереть ключи, чаты и скачанные модели", "Erase keys, chats and downloaded models");
    options.Visibility = Visibility.Visible; Tight();
    var box = (Grid)actions.Parent;
    box.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); box.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
    Grid.SetRow(actions, 1); actions.Margin = new Thickness(0, 18, 0, 0);
    w.Loaded += (a, b) => Rise(options, 0.35);
    Action run = null;
    run = () => {
      bool wipe = opt.IsChecked == true;
      Work(true);
      options.Visibility = Visibility.Collapsed;
      Tight(false);
      Hide(actions);
      Say(head, Program.T("Удаляем", "Uninstalling")); Say(sub, Program.T("Несколько секунд", "Just a few seconds"));
      StartRing(); target = 0.9;
      var ui = Dispatcher.CurrentDispatcher;
      Task.Factory.StartNew(() => Program.RunUninstaller(dir, wipe)).ContinueWith(t => ui.BeginInvoke(new Action(() => {
        if (t.IsFaulted) Fail(t.Exception.GetBaseException().Message, run);
        else Finish(Program.T("Удалено", "Uninstalled"), wipe ? Program.T("Программа и все её данные стёрты", "The app and all its data are gone") : Program.T("Чаты и ключи сохранились: они пригодятся, если вернётесь", "Your chats and keys are kept in case you come back"), Program.T("Закрыть", "Close"), Leave);
      })));
    };
    onGo = run;
    Application.Current.Run(w);
  }
}

// Современное окно выбора папки
static class FolderDialog {
  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class Dialog { }
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDialog {
    [PreserveSig] int Show(IntPtr owner);
    void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex(); void Advise(); void Unadvise();
    void SetOptions(uint o); void GetOptions(out uint o);
    void SetDefaultFolder(); void SetFolder(); void GetFolder(); void GetCurrentSelection(); void SetFileName(); void GetFileName();
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel(); void SetFileNameLabel();
    void GetResult(out IItem item);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IItem { void BindToHandler(); void GetParent(); void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name); }
  public static string Show(IntPtr owner) {
    var d = (IDialog)new Dialog();
    uint o; d.GetOptions(out o); d.SetOptions(o | 0x20 | 0x40); d.SetTitle(Program.T("Куда установить Rafferty AI", "Where to install Rafferty AI"));
    if (d.Show(owner) != 0) return null;
    IItem i; d.GetResult(out i);
    string n; i.GetDisplayName(0x80058000, out n);
    return n;
  }
}
