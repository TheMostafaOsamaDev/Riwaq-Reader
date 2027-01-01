//! The window's title bar on Linux, drawn by the app: no icon and no title,
//! only the window buttons, on the colour of the page below it. The system's
//! own bar wears the desktop's colours, which no Riwaq theme matches.
//!
//! A real GTK title bar rather than one in the page: GTK moves, maximizes and
//! resizes the window from it, hides it in full screen, and the page's own
//! coordinates stay as they were.

use serde::Deserialize;

/// How the bar looks, from the page (App.tsx).
#[derive(Deserialize)]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub struct Look {
    background: String,
    ink: String,
    minimize: String,
    maximize: String,
    restore: String,
    close: String,
}

/// Colour the title bar and name its buttons. Does nothing off Linux, where
/// the system draws the bar.
#[tauri::command]
pub fn style_title_bar(app: tauri::AppHandle, look: Look) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    return app
        .run_on_main_thread(move || linux::style(look))
        .map_err(|e| e.to_string());
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app, look);
        Ok(())
    }
}

#[cfg(target_os = "linux")]
pub use linux::install;

#[cfg(target_os = "linux")]
mod linux {
    use super::Look;
    use gtk::{cairo, gdk, glib::translate::ToGlibPtr, prelude::*};
    use std::{cell::RefCell, f64::consts::PI};

    #[derive(Clone, Copy)]
    enum Kind {
        Minimize,
        Maximize,
        Close,
    }

    struct Bar {
        css: gtk::CssProvider,
        window: gtk::ApplicationWindow,
        buttons: Vec<(Kind, gtk::Button)>,
        look: Option<Look>,
    }

    thread_local! {
        // GTK's objects stay on the main thread.
        static BAR: RefCell<Option<Bar>> = const { RefCell::new(None) };
    }

    /// Above the user's own gtk.css (800): KDE writes its window button
    /// pictures there.
    const PRIORITY: u32 = 900;
    const NAME: &str = "riwaq-main";

    /// Whether the desktop keeps the window buttons on the left, from its
    /// layout ("close,minimize:menu"). Only the side is taken: GTK's default
    /// names no button but close, even where the desktop shows all three.
    pub(super) fn buttons_on_left(layout: &str) -> bool {
        layout
            .split_once(':')
            .is_some_and(|(left, _)| left.split(',').any(|name| name.trim() == "close"))
    }

    /// Whether the desktop leaves the bar to an app that draws its own.
    /// Anywhere it does not, the window would have two.
    fn desktop_allows() -> bool {
        // gtk3-nocsd puts the system's bar back on every GTK window.
        if std::env::var("LD_PRELOAD").is_ok_and(|libs| has_nocsd(&libs)) {
            return false;
        }
        let (Some(display), Some(screen)) = (gdk::Display::default(), gdk::Screen::default())
        else {
            return false;
        };
        // On Wayland GTK tells the compositor itself.
        if display.backend().is_wayland() {
            return true;
        }
        if !display.backend().is_x11() {
            return false;
        }
        // On X11 a window manager that knows such windows says so. i3 and
        // other small ones don't, and put their own bar on top.
        extern "C" {
            // In libgdk-3, which the gtk crate links.
            fn gdk_x11_screen_supports_net_wm_hint(
                screen: *mut gdk::ffi::GdkScreen,
                property: gdk::ffi::GdkAtom,
            ) -> gtk::glib::ffi::gboolean;
        }
        let hint = gdk::Atom::intern("_GTK_FRAME_EXTENTS");
        // SAFETY: a live X11 screen and an atom, both only read.
        unsafe {
            gdk_x11_screen_supports_net_wm_hint(screen.to_glib_none().0, hint.to_glib_none().0) != 0
        }
    }

    pub(super) fn has_nocsd(preload: &str) -> bool {
        preload.contains("gtk3-nocsd")
    }

    /// Give the window its title bar, where the desktop allows it. Before the
    /// window is first shown.
    pub fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
        if !desktop_allows() {
            return Ok(());
        }
        let window = window.gtk_window()?;
        window.set_widget_name(NAME);
        let bar = gtk::Box::new(gtk::Orientation::Horizontal, 2);
        // The sides are the desktop's, in Arabic too.
        bar.set_direction(gtk::TextDirection::Ltr);

        let layout = gtk::Settings::default()
            .and_then(|s| s.gtk_decoration_layout())
            .unwrap_or_default();
        let left = buttons_on_left(&layout);
        let mut buttons = Vec::new();
        // From the window's corner inwards.
        let kinds = if left {
            [Kind::Close, Kind::Minimize, Kind::Maximize]
        } else {
            [Kind::Close, Kind::Maximize, Kind::Minimize]
        };
        for kind in kinds {
            let button = make_button(&window, kind);
            if left {
                bar.pack_start(&button, false, false, 0);
            } else {
                bar.pack_end(&button, false, false, 0);
            }
            buttons.push((kind, button));
        }

        let css = gtk::CssProvider::new();
        if let Some(screen) = gdk::Screen::default() {
            gtk::StyleContext::add_provider_for_screen(&screen, &css, PRIORITY);
        }
        window.set_titlebar(Some(&bar));
        bar.show_all();
        // "Maximize" becomes "Restore", and back.
        window.connect_is_maximized_notify(|_| {
            BAR.with_borrow(|bar| {
                if let Some(bar) = bar {
                    name_buttons(bar);
                }
            });
        });
        let bar = Bar {
            css,
            window,
            buttons,
            look: None,
        };
        load_css(&bar.css, None);
        BAR.set(Some(bar));
        Ok(())
    }

    pub fn style(look: Look) {
        BAR.with_borrow_mut(|bar| {
            let Some(bar) = bar else { return };
            let colour = |s: &str| s.parse::<gdk::RGBA>().ok();
            if let (Some(bg), Some(ink)) = (colour(&look.background), colour(&look.ink)) {
                load_css(&bar.css, Some((bg, ink)));
            }
            bar.look = Some(look);
            name_buttons(bar);
        });
    }

    fn name_buttons(bar: &Bar) {
        let Some(look) = &bar.look else { return };
        for (kind, button) in &bar.buttons {
            let name = match kind {
                Kind::Minimize => &look.minimize,
                Kind::Maximize if bar.window.is_maximized() => &look.restore,
                Kind::Maximize => &look.maximize,
                Kind::Close => &look.close,
            };
            button.set_tooltip_text(Some(name));
            button.queue_draw();
        }
    }

    fn load_css(css: &gtk::CssProvider, colours: Option<(gdk::RGBA, gdk::RGBA)>) {
        // Until the page says: the window's own colours.
        let (bg, ink) = colours.map_or(
            ("@theme_bg_color".to_string(), "@theme_fg_color".to_string()),
            |(bg, ink)| (bg.to_string(), ink.to_string()),
        );
        let text = format!(
            "
window#{NAME} decoration {{ border-radius: 10px 10px 0 0; }}
window#{NAME} .titlebar {{
  background: {bg};
  color: {ink};
  min-height: 0;
  padding: 5px 6px 1px;
  border: none;
  box-shadow: none;
  border-radius: 10px 10px 0 0;
}}
window#{NAME}.maximized decoration, window#{NAME}.fullscreen decoration,
window#{NAME}.tiled decoration, window#{NAME}.maximized .titlebar,
window#{NAME}.tiled .titlebar {{ border-radius: 0; }}
window#{NAME} .titlebar button {{
  background: none;
  color: {ink};
  min-width: 36px;
  min-height: 28px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 8px;
  box-shadow: none;
  outline: none;
  opacity: 0.75;
}}
window#{NAME} .titlebar button:hover {{
  background: alpha({ink}, 0.1);
  opacity: 1;
}}
window#{NAME} .titlebar button:active {{ background: alpha({ink}, 0.18); }}
window#{NAME} .titlebar:backdrop button {{ opacity: 0.45; }}
"
        );
        if let Err(e) = css.load_from_data(text.as_bytes()) {
            eprintln!("[title bar] style: {e}");
        }
    }

    fn make_button(window: &gtk::ApplicationWindow, kind: Kind) -> gtk::Button {
        let button = gtk::Button::new();
        // Tab stays in the page; the window has its own shortcuts.
        button.set_can_focus(false);
        button.set_valign(gtk::Align::Center);
        let art = gtk::DrawingArea::new();
        art.set_size_request(16, 16);
        art.set_halign(gtk::Align::Center);
        art.set_valign(gtk::Align::Center);
        let win = window.downgrade();
        art.connect_draw(move |art, cr| {
            let maximized = win.upgrade().is_some_and(|w| w.is_maximized());
            let style = art.style_context();
            let ink = style.color(style.state());
            cr.set_source_rgba(ink.red(), ink.green(), ink.blue(), ink.alpha());
            if let Err(e) = draw(cr, kind, maximized) {
                eprintln!("[title bar] button: {e}");
            }
            gtk::glib::Propagation::Proceed
        });
        button.add(&art);
        let win = window.downgrade();
        button.connect_clicked(move |_| {
            let Some(win) = win.upgrade() else { return };
            match kind {
                Kind::Minimize => win.iconify(),
                Kind::Maximize if win.is_maximized() => win.unmaximize(),
                Kind::Maximize => win.maximize(),
                Kind::Close => win.close(),
            }
        });
        button
    }

    /// One button's picture in a 16px box: the app's own line icons.
    fn draw(cr: &cairo::Context, kind: Kind, maximized: bool) -> Result<(), cairo::Error> {
        cr.set_line_width(1.4);
        cr.set_line_cap(cairo::LineCap::Round);
        cr.set_line_join(cairo::LineJoin::Round);
        match kind {
            Kind::Minimize => {
                cr.move_to(3.5, 8.0);
                cr.line_to(12.5, 8.0);
            }
            Kind::Maximize if maximized => {
                rounded(cr, 3.2, 5.6, 7.2);
                // The window behind it: the corner that shows.
                cr.move_to(6.0, 3.2);
                cr.line_to(11.3, 3.2);
                cr.arc(11.3, 4.7, 1.5, -PI / 2.0, 0.0);
                cr.line_to(12.8, 10.0);
            }
            Kind::Maximize => rounded(cr, 3.5, 3.5, 9.0),
            Kind::Close => {
                cr.move_to(4.0, 4.0);
                cr.line_to(12.0, 12.0);
                cr.move_to(12.0, 4.0);
                cr.line_to(4.0, 12.0);
            }
        }
        cr.stroke()
    }

    fn rounded(cr: &cairo::Context, x: f64, y: f64, size: f64) {
        let r = 1.8;
        cr.new_sub_path();
        for (cx, cy, from) in [
            (x + size - r, y + r, -PI / 2.0),
            (x + size - r, y + size - r, 0.0),
            (x + r, y + size - r, PI / 2.0),
            (x + r, y + r, PI),
        ] {
            cr.arc(cx, cy, r, from, from + PI / 2.0);
        }
        cr.close_path();
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::linux::{buttons_on_left, has_nocsd};

    #[test]
    fn keeps_the_desktops_side() {
        assert!(!buttons_on_left("icon:minimize,maximize,close"));
        assert!(!buttons_on_left("menu:close"));
        assert!(!buttons_on_left(""));
        assert!(buttons_on_left("close,minimize,maximize:"));
    }

    #[test]
    fn leaves_the_bar_to_gtk3_nocsd() {
        assert!(has_nocsd("/usr/lib/libgtk3-nocsd.so.0"));
        assert!(!has_nocsd("/usr/lib/libjemalloc.so"));
    }

    /// Linux has its own copy of the window's settings: the merge replaces
    /// whole lists. Only `visible` may differ.
    #[test]
    fn the_linux_window_matches_the_others() {
        let window = |text: &str| {
            let mut config: serde_json::Value = serde_json::from_str(text).unwrap();
            let mut windows = config["app"]["windows"].take();
            windows[0].as_object_mut().unwrap().remove("visible");
            windows
        };
        assert_eq!(
            window(include_str!("../tauri.linux.conf.json")),
            window(include_str!("../tauri.conf.json"))
        );
    }
}
