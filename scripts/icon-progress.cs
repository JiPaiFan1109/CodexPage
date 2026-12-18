using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;

namespace DynamicSkin {
    // The native ProgressBar still owns its range and automation peer. Its only
    // visuals are the application artwork and the percentage underneath it.
    public sealed class IconProgress : StackPanel {
        private sealed class Frames {
            private readonly ImageSource[] images = new ImageSource[101];
            public Frames(BitmapSource icon) {
                if (icon == null) return;
                images[100] = icon;
                var source = new FormatConvertedBitmap(icon, PixelFormats.Bgra32, null, 0);
                int stride = source.PixelWidth * 4;
                byte[] pixels = new byte[stride * source.PixelHeight];
                source.CopyPixels(pixels, stride, 0);
                for (int i = 0; i < pixels.Length; i += 4) {
                    // Same luminance weights as CSS grayscale(), preserving alpha.
                    byte gray = (byte)((722 * pixels[i] + 7152 * pixels[i+1] + 2126 * pixels[i+2] + 5000) / 10000);
                    pixels[i] = pixels[i+1] = pixels[i+2] = gray;
                }
                var image = BitmapSource.Create(source.PixelWidth, source.PixelHeight, 96, 96,
                                                PixelFormats.Bgra32, null, pixels, stride);
                image.Freeze();
                images[0] = image;
            }

            public ImageSource At(int value) {
                if (images[100] == null || images[value] != null) return images[value];
                // Enclose all four corners, including the paintbrush above the tile.
                double angle = value * Math.PI / 50;
                Point center = new Point(128, 128), top = new Point(128, -128);
                Point end = new Point(128 + Math.Sin(angle)*256, 128 - Math.Cos(angle)*256);
                var area = new Rect(0, 0, 256, 256);
                var layers = new DrawingGroup();
                using (var dc = layers.Open()) {
                    for (int part = 0; part < 2; part++) {
                        bool color = part == 1;
                        var sector = new StreamGeometry();
                        using (var path = sector.Open()) {
                            path.BeginFigure(center, true, true);
                            path.LineTo(top, false, false);
                            path.ArcTo(end, new Size(256, 256), 0, color ? value > 50 : value < 50,
                                color ? SweepDirection.Clockwise : SweepDirection.Counterclockwise, false, false);
                        }
                        dc.PushClip(sector);
                        dc.DrawImage(images[color ? 100 : 0], area);
                        dc.Pop();
                    }
                }
                var result = new DrawingImage(layers);
                result.Freeze();
                return images[value] = result;
            }
        }

        private readonly Image icon = new Image { Stretch = Stretch.Uniform };
        private readonly TextBlock number = new TextBlock {
            HorizontalAlignment = HorizontalAlignment.Center, FontWeight = FontWeights.SemiBold
        };
        private int last = -1;
        private static readonly DependencyProperty FramesProperty =
            DependencyProperty.Register("Frames", typeof(Frames), typeof(IconProgress));
        private static readonly DependencyProperty ValueProperty =
            DependencyProperty.Register("Value", typeof(double), typeof(IconProgress),
                new PropertyMetadata(0d, (d,e) => ((IconProgress)d).SetTarget((double)e.NewValue)));
        private static readonly DependencyProperty DisplayProperty =
            DependencyProperty.Register("Display", typeof(double), typeof(IconProgress),
                new PropertyMetadata(0d, (d,e) => ((IconProgress)d).Draw((double)e.NewValue)));

        public static ControlTemplate TemplateFor(BitmapSource source) {
            var visual = new FrameworkElementFactory(typeof(IconProgress));
            visual.SetValue(FramesProperty, new Frames(source));
            visual.SetBinding(ValueProperty, new Binding("Value") {
                RelativeSource = RelativeSource.TemplatedParent, Mode = BindingMode.OneWay
            });
            return new ControlTemplate(typeof(ProgressBar)) { VisualTree = visual };
        }

        public IconProgress() {
            IsHitTestVisible = false;
            RenderOptions.SetBitmapScalingMode(icon, BitmapScalingMode.HighQuality);
            Typography.SetNumeralAlignment(number, FontNumeralAlignment.Tabular);
            Children.Add(icon);
            Children.Add(number);
            IsVisibleChanged += (s,e) => { if (!IsVisible) BeginAnimation(DisplayProperty, null); };
        }

        protected override Size MeasureOverride(Size available) {
            var bar = (ProgressBar)TemplatedParent;
            if (bar == null) return base.MeasureOverride(available);
            // A compact download button needs room for the full four-character
            // label even when the available height calls for a smaller image.
            double size = Double.IsNaN(bar.Height) ? bar.Width
                : Math.Min(bar.Width, Math.Max(1, bar.Height - Math.Ceiling(bar.FontSize * 1.35) - 1));
            if (icon.Width != size) {
                icon.Width = icon.Height = size;
                number.Margin = new Thickness(0, Math.Max(1, Math.Round(size * .07)), 0, 0);
                number.SetBinding(TextBlock.ForegroundProperty, new Binding("Foreground") { Source = bar });
                number.SetBinding(TextBlock.FontSizeProperty, new Binding("FontSize") { Source = bar });
                Draw((double)GetValue(DisplayProperty));
            }
            return base.MeasureOverride(available);
        }

        private void SetTarget(double target) {
            double current = (double)GetValue(DisplayProperty);
            // Interpolate only between reported values. No timer can advance a stalled job.
            if (target - current >= 3 && IsVisible && SystemParameters.ClientAreaAnimation) {
                var shift = new DoubleAnimation(current, target, TimeSpan.FromMilliseconds(160)) {
                    FillBehavior = FillBehavior.Stop, EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
                };
                BeginAnimation(DisplayProperty, shift);
            } else BeginAnimation(DisplayProperty, null);
            // The animation masks this base value until it has caught up. Starting
            // another step midway uses the visible angle, not the previous target.
            SetValue(DisplayProperty, target);
        }

        private void Draw(double value) {
            var frames = (Frames)GetValue(FramesProperty);
            int percent = Math.Min(100, Math.Max(0, (int)Math.Round(value)));
            if (frames == null || percent == last) return;
            last = percent;
            icon.Source = frames.At(percent);
            number.Text = percent.ToString(CultureInfo.InvariantCulture) + "%";
        }
    }
}
