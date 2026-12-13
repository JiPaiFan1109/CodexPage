using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;

namespace DynamicSkin {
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
        private readonly MediaElement media;
        private PlaybackGroup group;
        private bool failed;
        private string activePath;
        private ThumbnailPlayback(MediaElement element) {
            media = element;
            media.LoadedBehavior = MediaState.Manual;
            media.UnloadedBehavior = MediaState.Close;
            media.IsMuted = true;
            media.Volume = 0;
            media.Opacity = 0;
            media.Loaded += delegate { Start(); };
            media.Unloaded += delegate { Detach(); };
            media.IsVisibleChanged += delegate { RefreshEligibility(); };
            media.IsEnabledChanged += delegate { RefreshEligibility(); };
            media.MediaOpened += delegate { if (media.Source != null) media.Opacity = 1; };
            media.MediaEnded += delegate { if (media.Source != null) { media.Position = TimeSpan.Zero; media.Play(); } };
            media.MediaFailed += delegate { failed = true; Close(); };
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
        private void Play() {
            if (media.Source == null) {
                try { media.Source = new Uri(activePath, UriKind.Absolute); media.Play(); }
                catch { failed = true; Close(); }
            }
        }
        private void Close() {
            media.Opacity = 0;
            if (media.Source == null) return;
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
}
