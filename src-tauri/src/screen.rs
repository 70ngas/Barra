//! Captura de pantalla ligera en Windows usando Win32 GDI, sin dependencias extra.

use base64::Engine as _;
use serde::Serialize;
use std::sync::OnceLock;

static APP_HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();

pub fn init_app_handle(app: tauri::AppHandle) {
    let _ = APP_HANDLE.set(app);
}

pub fn show_screen_guide_global(x: i32, y: i32, label: Option<String>) -> Result<(), String> {
    let app = APP_HANDLE
        .get()
        .ok_or_else(|| "AppHandle no inicializado".to_string())?;
    show_screen_guide(app.clone(), x, y, label)
}

#[derive(Debug, Clone, Serialize)]
pub struct ScreenCapture {
    pub width: i32,
    pub height: i32,
    pub data_url: String,
}

/// Convierte píxeles BGRA (top-down) a JPEG ligero (máx 1280 px de ancho).
fn encode_jpeg_b64(width: i32, height: i32, bgra: &[u8]) -> Result<(i32, i32, String), String> {
    use image::codecs::jpeg::JpegEncoder;
    use image::imageops::FilterType;
    use image::RgbImage;

    let mut rgb = Vec::with_capacity((width * height * 3) as usize);
    for px in bgra.chunks_exact(4) {
        rgb.push(px[2]); // R
        rgb.push(px[1]); // G
        rgb.push(px[0]); // B
    }
    let img = RgbImage::from_raw(width as u32, height as u32, rgb)
        .ok_or_else(|| "Buffer de imagen inválido".to_string())?;

    let (out_w, out_h, final_img) = if width > 1280 {
        let new_h = ((height as f64) * (1280.0 / width as f64)).round() as u32;
        let resized = image::imageops::resize(&img, 1280, new_h.max(1), FilterType::Triangle);
        (1280i32, new_h.max(1) as i32, resized)
    } else {
        (width, height, img)
    };

    let mut jpg = Vec::new();
    let mut enc = JpegEncoder::new_with_quality(&mut jpg, 75);
    enc.encode(
        final_img.as_raw(),
        out_w as u32,
        out_h as u32,
        image::ExtendedColorType::Rgb8,
    )
    .map_err(|e| e.to_string())?;

    Ok((
        out_w,
        out_h,
        base64::engine::general_purpose::STANDARD.encode(&jpg),
    ))
}

/// Captura la pantalla principal y devuelve un `data:image/bmp;base64,...`.
#[tauri::command]
pub fn capture_screen() -> Result<ScreenCapture, String> {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Graphics::Gdi::{
            BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
            GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
            SRCCOPY,
        };
        use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

        let width = GetSystemMetrics(SM_CXSCREEN);
        let height = GetSystemMetrics(SM_CYSCREEN);
        if width <= 0 || height <= 0 {
            return Err("Resolución de pantalla inválida".into());
        }

        let hdc_screen = GetDC(None);
        if hdc_screen.is_invalid() {
            return Err("No se pudo obtener el contexto de pantalla".into());
        }
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        let hbm = CreateCompatibleBitmap(hdc_screen, width, height);
        let old = SelectObject(hdc_mem, hbm.into());

        let ok = BitBlt(hdc_mem, 0, 0, width, height, Some(hdc_screen), 0, 0, SRCCOPY);
        let mut pixels = vec![0u8; (width * height * 4) as usize];

        if ok.is_ok() {
            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width,
                    biHeight: -height,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            GetDIBits(
                hdc_mem,
                hbm,
                0,
                height as u32,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            );
        }

        SelectObject(hdc_mem, old);
        let _ = DeleteObject(hbm.into());
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(None, hdc_screen);

        if ok.is_err() {
            return Err("Falló BitBlt al capturar pantalla".into());
        }

        let (out_w, out_h, b64) = encode_jpeg_b64(width, height, &pixels)?;
        Ok(ScreenCapture {
            width: out_w,
            height: out_h,
            data_url: format!("data:image/jpeg;base64,{}", b64),
        })
    }
    #[cfg(not(windows))]
    {
        Err("Captura de pantalla solo soportada en Windows".into())
    }
}

/// Muestra un indicador visual (anillo animado) en `(x, y)` durante unos segundos
/// para guiar al usuario sobre dónde hacer clic.
#[tauri::command]
pub fn show_screen_guide(
    app: tauri::AppHandle,
    x: i32,
    y: i32,
    label: Option<String>,
) -> Result<(), String> {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

    if let Some(existing) = app.get_webview_window("screen-guide") {
        let _ = existing.close();
    }

    let safe_label = label
        .unwrap_or_default()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");

    let html = format!(
        r#"<!doctype html><html><head><meta charset="utf-8"><style>
        html,body{{margin:0;padding:0;background:transparent;overflow:hidden;font-family:system-ui,sans-serif}}
        .wrap{{width:120px;height:120px;display:flex;flex-direction:column;align-items:center;justify-content:center}}
        .ring{{width:44px;height:44px;border-radius:50%;border:3px solid #38bdf8;box-shadow:0 0 18px rgba(56,189,248,.75);animation:pulse 1.1s ease-out infinite}}
        .lbl{{margin-top:6px;padding:2px 8px;border-radius:10px;background:rgba(15,23,42,.88);color:#f8fafc;font-size:11px;white-space:nowrap}}
        @keyframes pulse{{0%{{transform:scale(.75);opacity:1}}100%{{transform:scale(1.45);opacity:0}}}}
        </style></head><body><div class="wrap"><div class="ring"></div>{lbl}</div></body></html>"#,
        lbl = if safe_label.is_empty() {
            String::new()
        } else {
            format!(r#"<div class="lbl">{}</div>"#, safe_label)
        }
    );

    let url = format!(
        "data:text/html;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(html.as_bytes())
    );
    let parsed: tauri::Url = url.parse().map_err(|e| format!("{e}"))?;

    let win = WebviewWindowBuilder::new(&app, "screen-guide", WebviewUrl::External(parsed))
        .title("Guía")
        .inner_size(140.0, 140.0)
        .position((x - 70) as f64, (y - 70) as f64)
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .build()
        .map_err(|e| e.to_string())?;

    let _ = win.set_ignore_cursor_events(true);

    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        let _ = win.close();
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encode_jpeg_b64_produces_valid_jpeg() {
        let pixels = vec![128u8; 4 * 4 * 4]; // 4x4 BGRA
        let (w, h, b64) = encode_jpeg_b64(4, 4, &pixels).expect("jpeg ok");
        assert_eq!((w, h), (4, 4));
        let raw = base64::engine::general_purpose::STANDARD.decode(&b64).unwrap();
        assert_eq!(&raw[0..2], &[0xFF, 0xD8]); // JPEG SOI marker
    }
}
