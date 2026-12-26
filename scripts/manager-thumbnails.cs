using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace DynamicSkin {
    // Phones store a photo as the sensor saw it and note how to turn it. Codex and the
    // thumbnails follow that note, WPF does not. Leaves the stream at its beginning.
    public static class PhotoRotation {
        public static Rotation Read(System.IO.Stream stream) {
            try {
                var frame = BitmapDecoder.Create(stream, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None).Frames[0];
                var data = frame.Metadata as BitmapMetadata;
                object value = data == null ? null : data.GetQuery("System.Photo.Orientation");
                if (value is ushort) {
                    switch ((ushort)value) {
                        case 3: return Rotation.Rotate180;
                        case 6: return Rotation.Rotate90;
                        case 8: return Rotation.Rotate270;
                    }
                }
            } catch (Exception) {
                // The note is optional. Many formats have none.
            } finally { stream.Position = 0; }
            return Rotation.Rotate0;
        }
    }

    // One background decode at a time, only for the item still selected after
    // the user stops browsing. Keep the existing thumbnail until the image is ready.
    public sealed class GalleryCover {
        private readonly Image image;
        private readonly DispatcherTimer debounce;
        private string requested;
        private long generation;
        private bool decoding, closed;
        public GalleryCover(Window owner, Image target) {
            image = target;
            debounce = new DispatcherTimer(DispatcherPriority.Background, owner.Dispatcher);
            debounce.Interval = TimeSpan.FromMilliseconds(150);
            debounce.Tick += delegate { debounce.Stop(); Start(); };
            owner.Closed += delegate { closed = true; Select(null, null); };
        }
        public void Select(string path, ImageSource poster) {
            generation++;
            debounce.Stop();
            image.Source = poster;
            requested = path;
            if (!closed && !String.IsNullOrEmpty(path)) debounce.Start();
        }
        private void Start() {
            if (closed || decoding || String.IsNullOrEmpty(requested)) return;
            string path = requested;
            long ticket = generation;
            decoding = true;
            var dispatcher = image.Dispatcher;
            System.Threading.ThreadPool.QueueUserWorkItem(delegate {
                ImageSource source = null;
                try {
                    using (var stream = new System.IO.FileStream(path, System.IO.FileMode.Open,
                        System.IO.FileAccess.Read, System.IO.FileShare.ReadWrite | System.IO.FileShare.Delete)) {
                        var turn = PhotoRotation.Read(stream);
                        var decoder = BitmapDecoder.Create(stream, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None);
                        var first = decoder.Frames[0];
                        double w = first.PixelWidth, h = first.PixelHeight;
                        if (w > 0 && h > 0 && w * h <= 64000000) {
                            stream.Position = 0;
                            var bitmap = new BitmapImage();
                            bitmap.BeginInit();
                            bitmap.CacheOption = BitmapCacheOption.OnLoad;
                            bitmap.StreamSource = stream;
                            // Fit into a bounded surface even for a very tall imported photo.
                            if (w >= h) bitmap.DecodePixelWidth = (int)Math.Min(w, 1600);
                            else bitmap.DecodePixelHeight = (int)Math.Min(h, 1600);
                            bitmap.Rotation = turn;
                            bitmap.EndInit();
                            bitmap.Freeze();
                            source = bitmap;
                        }
                    }
                } catch (Exception) {
                    // Optional higher-resolution image. The verified card remains usable.
                }
                if (dispatcher.HasShutdownStarted) return;
                dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(delegate {
                    decoding = false;
                    if (closed) return;
                    if (ticket != generation) { if (!debounce.IsEnabled) Start(); return; }
                    if (source != null) image.Source = source;
                }));
            });
        }
    }

    // The manager and its editor often stay open behind a maximized Codex. Nobody sees their
    // videos there, yet they keep most of a processor core and hundreds of megabytes busy.
    public sealed class WindowCover {
        private const int StyleIndex = -16, MaximizeBox = 0x10000, Caption = 0xC00000;
        private const int ExtendedIndex = -20, ClickThrough = 0x20, Layered = 0x80000, OwnSurface = 0x200000;
        // A line of this many pixels is the least that counts as something to see.
        private const int Least = 4;
        private static readonly TimeSpan Delay = TimeSpan.FromSeconds(3), Pause = TimeSpan.FromMilliseconds(500);
        private readonly System.Diagnostics.Stopwatch covered = new System.Diagnostics.Stopwatch(), looked = new System.Diagnostics.Stopwatch();
        private bool hidden;
        public void Reset() { covered.Reset(); looked.Reset(); hidden = false; }
        // True once nobody could see any of these elements for a few seconds.
        public bool Hides(Window window, params FrameworkElement[] elements) {
            if (elements.Length == 0) { Reset(); return false; }
            // A look goes through all windows above this one. Twice a second is soon enough.
            if (looked.IsRunning && looked.Elapsed < Pause) return hidden;
            looked.Restart();
            if (Shows(window, elements)) covered.Reset(); else covered.Start();
            return hidden = covered.Elapsed >= Delay;
        }
        // False only when all of these elements lie below other windows or outside the screens.
        public static bool Shows(Window window, params FrameworkElement[] elements) {
            if (window.WindowState == WindowState.Minimized || !DesktopShows()) return false;
            IntPtr handle = new System.Windows.Interop.WindowInteropHelper(window).Handle;
            if (handle == IntPtr.Zero) return true;
            var above = new List<Edges>();
            bool found = false;
            Edges frame;
            EnumWindows(delegate(IntPtr other, IntPtr unused) {
                Edges edges;
                found = other == handle;
                if (!found && Covers(other, out edges)) above.Add(edges);
                return !found;
            }, IntPtr.Zero);
            if (!found || !Find(handle, out frame)) return true;
            if (Cloaked(handle)) return false;
            // A window that is not on any screen at all counts as visible.
            bool onScreen = MonitorFromWindow(handle, 0) != IntPtr.Zero;
            foreach (FrameworkElement element in elements) {
                if (PresentationSource.FromVisual(element) == null) return true;
                Rect area = new Rect(element.PointToScreen(new Point(0, 0)), element.PointToScreen(new Point(element.ActualWidth, element.ActualHeight)));
                // An element without a size yet counts by its place. What is scrolled out of the window does not show.
                if (Remains(Common(frame, new Edges { Left = (int)area.Left, Top = (int)area.Top,
                    Right = (int)Math.Max(area.Right, area.Left + Least), Bottom = (int)Math.Max(area.Bottom, area.Top + Least) }), above, onScreen)) return true;
            }
            return false;
        }
        // What there is to see of another program: 2 when a window of it shows, 1 when none does, and
        // 0 when it has none at all, not even a hidden one, because it has ended. Asking for the process
        // takes ten times as long. What cannot be maximized, like a pet on the desktop, does not show.
        public static int Look(int process) {
            bool desktop = DesktopShows();
            int seen = 0;
            var above = new List<Edges>();
            EnumWindows(delegate(IntPtr window, IntPtr unused) {
                uint owner;
                Edges edges;
                if (GetWindowThreadProcessId(window, out owner) != 0 && owner == process) {
                    seen = desktop && IsWindowVisible(window) && !IsIconic(window) && !Cloaked(window) &&
                        (GetWindowLong(window, StyleIndex) & MaximizeBox) != 0 && Find(window, out edges) && Remains(edges, above, true) ? 2 : 1;
                }
                if (Covers(window, out edges)) above.Add(edges);
                return seen != 2;
            }, IntPtr.Zero);
            return seen;
        }
        // Whether the windows above leave something of this area in sight.
        private static bool Remains(Edges area, List<Edges> above, bool onScreen) {
            // Subtract blocked positions of a square's top left. A visible square can straddle several thin pieces.
            const int margin = Least - 1;
            area.Right -= margin;
            area.Bottom -= margin;
            var parts = new List<Edges> { area };
            foreach (Edges window in above) {
                if (window.Left >= window.Right || window.Top >= window.Bottom) continue;
                Edges cover = window;
                cover.Left -= margin;
                cover.Top -= margin;
                for (int i = parts.Count - 1; i >= 0; i--) {
                    Edges part = parts[i], below = Common(part, cover);
                    if (below.Left >= below.Right || below.Top >= below.Bottom) continue;
                    parts[i] = new Edges { Left = part.Left, Top = part.Top, Right = part.Right, Bottom = below.Top };
                    parts.Add(new Edges { Left = part.Left, Top = below.Bottom, Right = part.Right, Bottom = part.Bottom });
                    parts.Add(new Edges { Left = part.Left, Top = below.Top, Right = below.Left, Bottom = below.Bottom });
                    parts.Add(new Edges { Left = below.Right, Top = below.Top, Right = part.Right, Bottom = below.Bottom });
                }
                parts.RemoveAll(delegate(Edges part) { return part.Left >= part.Right || part.Top >= part.Bottom; });
                if (parts.Count == 0) return false;
            }
            return parts.Exists(delegate(Edges part) {
                if (part.Left >= part.Right || part.Top >= part.Bottom) return false;
                part.Right += margin;
                part.Bottom += margin;
                return !onScreen || MonitorFromRect(ref part, 0) != IntPtr.Zero;
            });
        }
        // Whether a window hides what lies below it, and where. When Windows does not tell for certain, it does not:
        // many programs lay windows over the screen that are empty for the most part.
        private static bool Covers(IntPtr window, out Edges edges) {
            edges = new Edges();
            if (!IsWindowVisible(window) || Cloaked(window) || !Find(window, out edges)) return false;
            int style = GetWindowLong(window, StyleIndex), extended = GetWindowLong(window, ExtendedIndex);
            uint key, flags;
            byte alpha;
            Edges shape, whole;
            if ((extended & ClickThrough) != 0 || (extended & OwnSurface) != 0 && (style & Caption) != Caption) return false;
            // Without attributes every pixel has an opacity of its own. 1 is a colour nobody sees, 2 an opacity for all.
            if ((extended & Layered) != 0 && (!GetLayeredWindowAttributes(window, out key, out alpha, out flags) ||
                (flags & 1) != 0 || (flags & 2) != 0 && alpha < 255)) return false;
            // Invisible resize borders of framed windows do not hide the picture below.
            const int thickFrame = 0x40000, frameBounds = 9;
            if ((style & (Caption | thickFrame)) == (Caption | thickFrame) && !IsZoomed(window) &&
                DwmGetWindowAttribute(window, frameBounds, out whole, 16) == 0) edges = Common(edges, whole);
            // Most windows have no shape of their own (0). Some browsers set one that is a rectangle (2).
            int kind = GetWindowRgnBox(window, out shape);
            if (kind == 2 && GetWindowRect(window, out whole)) edges = Common(edges, new Edges {
                Left = whole.Left + shape.Left, Top = whole.Top + shape.Top, Right = whole.Left + shape.Right, Bottom = whole.Top + shape.Bottom });
            return kind == 0 || kind == 2;
        }
        // A maximized window reaches over the edges of its screen, but nothing shows there.
        private static bool Find(IntPtr window, out Edges edges) {
            if (!GetWindowRect(window, out edges)) return false;
            var screen = new Screen { Size = 40 };
            if (IsZoomed(window) && GetMonitorInfo(MonitorFromWindow(window, 2), ref screen)) edges = Common(edges, screen.All);
            return true;
        }
        private static Edges Common(Edges one, Edges other) {
            return new Edges { Left = Math.Max(one.Left, other.Left), Top = Math.Max(one.Top, other.Top),
                Right = Math.Min(one.Right, other.Right), Bottom = Math.Min(one.Bottom, other.Bottom) };
        }
        // On another virtual desktop, or an app that Windows has put to sleep.
        private static bool Cloaked(IntPtr window) {
            int cloaked;
            return DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0;
        }
        // The lock screen has a desktop of its own that no program of the user can open.
        // Where the desktop could never be opened, that says nothing.
        private static bool DesktopShows() {
            IntPtr desktop = OpenInputDesktop(0, false, 1);
            if (desktop == IntPtr.Zero) return !desktopKnown;
            CloseDesktop(desktop);
            return desktopKnown = true;
        }
        private static bool desktopKnown;
        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        private struct Edges { public int Left, Top, Right, Bottom; }
        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        private struct Screen { public int Size; public Edges All, Work; public uint Flags; }
        private delegate bool WindowVisitor(IntPtr window, IntPtr unused);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool EnumWindows(WindowVisitor visitor, IntPtr unused);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr window);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr window);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool IsZoomed(IntPtr window);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern int GetWindowLong(IntPtr window, int index);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr window, out Edges edges);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern int GetWindowRgnBox(IntPtr window, out Edges edges);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool GetLayeredWindowAttributes(IntPtr window, out uint key, out byte alpha, out uint flags);
        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Edges bounds, int size);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern IntPtr MonitorFromRect(ref Edges edges, uint otherwise);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr window, uint otherwise);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool GetMonitorInfo(IntPtr monitor, ref Screen screen);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool CloseDesktop(IntPtr desktop);
    }

    // The focused preview reuses one element. A video that is still opening opens
    // first, then the element closes or shows the next file. See ThumbnailPlayback.Close.
    public sealed class PreviewPlayback {
        private static readonly DependencyProperty ControllerProperty = DependencyProperty.RegisterAttached(
            "PreviewController", typeof(PreviewPlayback), typeof(PreviewPlayback));
        private readonly MediaElement media;
        private readonly DispatcherTimer giveUp, watch;
        private readonly WindowCover cover = new WindowCover();
        private Uri wanted;
        private bool opening, hidden;
        private PreviewPlayback(MediaElement element) {
            media = element;
            media.LoadedBehavior = MediaState.Manual;
            media.UnloadedBehavior = MediaState.Manual;
            media.Unloaded += delegate { Want(null); };
            giveUp = new DispatcherTimer(DispatcherPriority.Background, media.Dispatcher);
            giveUp.Interval = TimeSpan.FromSeconds(20);
            giveUp.Tick += delegate { Settled(null); };
            watch = new DispatcherTimer(DispatcherPriority.Background, media.Dispatcher);
            watch.Interval = TimeSpan.FromMilliseconds(250);
            watch.Tick += delegate { Look(); };
            media.MediaOpened += delegate(object sender, RoutedEventArgs args) { Settled(args); };
            media.MediaFailed += delegate(object sender, ExceptionRoutedEventArgs args) { Settled(args); };
        }
        // Attach before other handlers, so they never see a video nobody wants any more.
        public static void Attach(MediaElement media) {
            if (media.GetValue(ControllerProperty) == null) media.SetValue(ControllerProperty, new PreviewPlayback(media));
        }
        public static void Show(MediaElement media, Uri source) { Request(media, source); }
        public static void Stop(MediaElement media) { Request(media, null); }
        private static void Request(MediaElement media, Uri source) {
            Attach(media);
            ((PreviewPlayback)media.GetValue(ControllerProperty)).Want(source);
        }
        // Also true while the video is closed because nobody can see it.
        public static bool Wants(MediaElement media, string path) {
            PreviewPlayback player = (PreviewPlayback)media.GetValue(ControllerProperty);
            return player != null && player.wanted != null && String.Equals(player.wanted.LocalPath, path, StringComparison.OrdinalIgnoreCase);
        }
        private Uri Shown { get { return hidden ? null : wanted; } }
        private void Want(Uri source) {
            wanted = source;
            hidden = false;
            cover.Reset();
            watch.IsEnabled = source != null;
            Update();
        }
        private void Look() {
            Window window = Window.GetWindow(media);
            bool now = window != null && (window.WindowState == WindowState.Minimized ||
                cover.Hides(window, media.Parent as FrameworkElement ?? media));
            if (now == hidden) return;
            hidden = now;
            Update();
        }
        private void Settled(RoutedEventArgs args) {
            opening = false;
            giveUp.Stop();
            if (Shown != null && Shown.Equals(media.Source)) return;
            if (args != null) args.Handled = true;
            Update();
        }
        private void Update() {
            if (opening || (Shown != null && Shown.Equals(media.Source))) return;
            if (media.Source != null) {
                media.Close();
                media.Source = null;
            }
            if (Shown == null) return;
            opening = true;
            giveUp.Start();
            media.Source = Shown;
            media.Play();
        }
    }

    // One muted player per realized video card; no media survives an unloaded card.
    public sealed class ThumbnailPlayback {
        // Bound decoder use even when a full page of video cards is realized.
        private const int MaxPlaying = 3;
        static ThumbnailPlayback() {
            EventManager.RegisterClassHandler(typeof(MediaElement), FrameworkElement.LoadedEvent,
                new RoutedEventHandler(delegate(object sender, RoutedEventArgs args) { Attach((MediaElement)sender); }));
        }
        public static void Initialize() { }
        private static readonly DependencyProperty ControllerProperty = DependencyProperty.RegisterAttached(
            "Controller", typeof(ThumbnailPlayback), typeof(ThumbnailPlayback));
        private static readonly DependencyProperty GroupProperty = DependencyProperty.RegisterAttached(
            "ThumbnailGroup", typeof(PlaybackGroup), typeof(ThumbnailPlayback));
        // Every player that has a source, including one that only finishes opening
        // before it closes. Such a player may already be off the page.
        private static readonly List<ThumbnailPlayback> Open = new List<ThumbnailPlayback>();
        private readonly MediaElement media;
        private PlaybackGroup group;
        private bool failed, opening, closing;
        private string activePath;
        private readonly DispatcherTimer giveUp;
        private ThumbnailPlayback(MediaElement element) {
            media = element;
            media.LoadedBehavior = MediaState.Manual;
            media.UnloadedBehavior = MediaState.Manual;
            media.IsMuted = true;
            media.Volume = 0;
            media.Opacity = 0;
            media.Loaded += delegate { Start(); };
            media.Unloaded += delegate { Detach(); };
            media.IsVisibleChanged += delegate { RefreshEligibility(); };
            media.IsEnabledChanged += delegate { RefreshEligibility(); };
            giveUp = new DispatcherTimer(DispatcherPriority.Background, media.Dispatcher);
            giveUp.Interval = TimeSpan.FromSeconds(20);
            giveUp.Tick += delegate { Release(); };
            media.MediaOpened += delegate {
                opening = false;
                if (closing) Release();
                else if (media.Source != null) media.Opacity = 1;
            };
            media.MediaEnded += delegate { if (media.Source != null) { media.Position = TimeSpan.Zero; media.Play(); } };
            media.MediaFailed += delegate {
                // A late failure of the previous video says nothing about the current one.
                if (Shows(activePath)) failed = true;
                media.Opacity = 0;
                Release();
            };
            Start();
        }
        public static void Attach(MediaElement media) {
            if (media == null || media.Name != "ThumbnailVideo" || media.GetValue(ControllerProperty) != null) return;
            media.SetValue(ControllerProperty, new ThumbnailPlayback(media));
        }
        private void Start() {
            if (!media.IsLoaded || group != null) return;
            Window window = Window.GetWindow(media);
            if (window == null) return;
            group = (PlaybackGroup)window.GetValue(GroupProperty);
            if (group == null) {
                group = new PlaybackGroup(window);
                window.SetValue(GroupProperty, group);
            }
            group.Add(this);
        }
        private ListBoxItem Card() {
            for (DependencyObject node = VisualTreeHelper.GetParent(media); node != null; node = VisualTreeHelper.GetParent(node)) {
                ListBoxItem card = node as ListBoxItem;
                if (card != null) return card;
            }
            return null;
        }
        private bool VisibleInViewport() {
            FrameworkElement boundsElement = media;
            DependencyObject parent = VisualTreeHelper.GetParent(media);
            while (parent != null) {
                // A source-less MediaElement can measure to zero until preroll.
                // Use its card's geometry to decide whether to open that source.
                if (parent is ListBoxItem) boundsElement = (ListBoxItem)parent;
                ScrollContentPresenter viewport = parent as ScrollContentPresenter;
                if (viewport != null) {
                    Rect bounds = boundsElement.TransformToAncestor(viewport).TransformBounds(new Rect(boundsElement.RenderSize));
                    if (!bounds.IntersectsWith(new Rect(viewport.RenderSize))) return false;
                }
                parent = VisualTreeHelper.GetParent(parent);
            }
            return boundsElement.ActualWidth > 0 && boundsElement.ActualHeight > 0;
        }
        private bool Eligible() {
            string path = media.Tag as string;
            if (!String.Equals(path, activePath, StringComparison.OrdinalIgnoreCase)) {
                Close(); failed = false; activePath = path;
            }
            return !String.IsNullOrEmpty(path) && !failed && media.IsLoaded && media.IsVisible && media.IsEnabled && VisibleInViewport();
        }
        private void RefreshEligibility() {
            if (!media.IsVisible || !media.IsEnabled) Close();
        }
        private bool Shows(string path) {
            return media.Source != null && String.Equals(media.Source.LocalPath, path, StringComparison.OrdinalIgnoreCase);
        }
        private void Play() {
            if (closing && Shows(activePath)) {
                // The card came back before its video had opened. Keep that player.
                closing = false;
                giveUp.Stop();
            }
            if (media.Source != null || Open.Count >= MaxPlaying) return;
            try {
                opening = true;
                Open.Add(this);
                media.Source = new Uri(activePath, UriKind.Absolute);
                media.Play();
            } catch { failed = true; Release(); }
        }
        // Windows Media can keep a file locked until this process exits when a player
        // is closed while it is still opening, and the wallpaper then cannot be deleted.
        private void Close() {
            media.Opacity = 0;
            if (media.Source == null || closing) return;
            if (!opening) { Release(); return; }
            closing = true;
            giveUp.Start();
        }
        private void Release() {
            opening = closing = false;
            giveUp.Stop();
            Open.Remove(this);
            media.Close();
            media.Source = null;
        }
        private void Detach() {
            Close();
            PlaybackGroup previous = group;
            group = null;
            if (previous != null) previous.Remove(this);
        }

        private sealed class PlaybackGroup {
            private readonly Window window;
            private readonly DispatcherTimer timer;
            private readonly List<ThumbnailPlayback> players = new List<ThumbnailPlayback>();
            private ThumbnailPlayback hoverCandidate;
            private ThumbnailPlayback stableHover;
            private DateTime hoverSince;
            private readonly WindowCover cover = new WindowCover();

            public PlaybackGroup(Window owner) {
                window = owner;
                timer = new DispatcherTimer(DispatcherPriority.Background, owner.Dispatcher);
                timer.Interval = TimeSpan.FromMilliseconds(150);
                timer.Tick += delegate { Update(); };
                window.StateChanged += WindowChanged;
                window.Closed += WindowClosed;
                timer.Start();
            }
            public void Add(ThumbnailPlayback player) { players.Add(player); }
            public void Remove(ThumbnailPlayback player) {
                players.Remove(player);
                if (hoverCandidate == player) hoverCandidate = null;
                if (stableHover == player) stableHover = null;
                if (players.Count == 0) Dispose();
            }
            private void WindowChanged(object sender, EventArgs args) { Update(); }
            private void WindowClosed(object sender, EventArgs args) {
                foreach (ThumbnailPlayback player in players.ToArray()) player.Detach();
            }
            private void Dispose() {
                timer.Stop();
                window.StateChanged -= WindowChanged;
                window.Closed -= WindowClosed;
                window.ClearValue(GroupProperty);
            }
            private void Update() {
                List<ThumbnailPlayback> eligible = new List<ThumbnailPlayback>();
                ThumbnailPlayback hovered = null;
                ThumbnailPlayback selected = null;
                if (window.WindowState != WindowState.Minimized && SystemParameters.ClientAreaAnimation) {
                    foreach (ThumbnailPlayback player in players) {
                        if (!player.Eligible()) continue;
                        eligible.Add(player);
                        ListBoxItem card = player.Card();
                        if (card == null) continue;
                        if (card.IsMouseOver) hovered = player;
                        if (card.IsSelected) selected = player;
                    }
                }
                if (cover.Hides(window, eligible.ConvertAll(player => (FrameworkElement)player.Card() ?? player.media).ToArray())) eligible.Clear();
                if (hoverCandidate != hovered) { hoverCandidate = hovered; hoverSince = DateTime.UtcNow; }
                if ((DateTime.UtcNow - hoverSince).TotalMilliseconds >= 150) stableHover = hoverCandidate;
                if (stableHover != null && eligible.Remove(stableHover)) eligible.Insert(0, stableHover);
                if (selected != null && selected != stableHover && eligible.Remove(selected)) {
                    eligible.Insert(eligible.Count > 0 && eligible[0] == stableHover ? 1 : 0, selected);
                }
                if (eligible.Count > MaxPlaying) eligible.RemoveRange(MaxPlaying, eligible.Count - MaxPlaying);
                // Close displaced sources before opening their replacements.
                foreach (ThumbnailPlayback player in players) if (!eligible.Contains(player)) player.Close();
                foreach (ThumbnailPlayback player in eligible) player.Play();
            }
        }
    }

    public static class ManagerTaskbar {
        [System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
        public static extern int SetCurrentProcessExplicitAppUserModelID(string appId);
    }

    // WPF cannot bind ImageSource from a PSObject-wrapped property reliably.
    public sealed class WallpaperCard : System.ComponentModel.INotifyPropertyChanged {
        public event System.ComponentModel.PropertyChangedEventHandler PropertyChanged;
        void Notify(string name) { var handler = PropertyChanged; if (handler != null) handler(this, new System.ComponentModel.PropertyChangedEventArgs(name)); }
        string downloadVisibility = "Collapsed", progressVisibility = "Collapsed", progressText = "";
        int progressValue;
        public int ProgressValue { get { return progressValue; } set { progressValue = value; Notify("ProgressValue"); } }
        public string DownloadVisibility { get { return downloadVisibility; } set { downloadVisibility = value; Notify("DownloadVisibility"); } }
        public string ProgressVisibility { get { return progressVisibility; } set { progressVisibility = value; Notify("ProgressVisibility"); } }
        public string ProgressText { get { return progressText; } set { progressText = value; Notify("ProgressText"); } }
        public string CloudVisibility { get; set; }
        public string FavoriteVisibility { get; set; }
        public bool IsRemoteTheme { get; set; }
        public string DownloadLabel { get { return IsRemoteTheme ? "下载主题" : "下载壁纸"; } }
        public string MenuVisibility { get { return CloudVisibility == "Visible" ? "Collapsed" : "Visible"; } }
        public string SizeText { get; set; }
        public string SendStyle { get; set; }
        public string SendPath { get; set; }
        public string SendInk { get; set; }
        public string SendFill { get; set; }
        public string GlyphVisibility { get { return string.IsNullOrEmpty(SendPath) ? "Collapsed" : "Visible"; } }
        public string DetailVisibility { get { return string.IsNullOrEmpty(SendStyle) ? "Collapsed" : "Visible"; } }
        public string Id { get; set; }
        public object Item { get; set; }
        public string Name { get; set; }
        public string Caption { get; set; }
        public string Placeholder { get; set; }
        public string CurrentVisibility { get; set; }
        public string PlayVisibility { get; set; }
        public string VideoPath { get; set; }
        public double CardWidth { get; set; }
        public double CardHeight { get; set; }
        public System.Windows.Media.ImageSource ThumbnailImage { get; set; }
    }
}
