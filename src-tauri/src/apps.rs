use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
pub struct AppEntry {
    pub name: String,
    pub path: String,
}

fn start_menu_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        dirs.push(PathBuf::from(appdata).join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    if let Ok(programdata) = std::env::var("ProgramData") {
        dirs.push(PathBuf::from(programdata).join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    dirs
}

fn walk(dir: &Path, depth: u32, seen: &mut HashSet<String>, out: &mut Vec<AppEntry>) {
    if depth > 3 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk(&path, depth + 1, seen, out);
            continue;
        }
        let extension = path.extension().and_then(|e| e.to_str()).unwrap_or("");
        if !extension.eq_ignore_ascii_case("lnk") && !extension.eq_ignore_ascii_case("exe") {
            continue;
        }
        let Some(name) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.is_empty() || !seen.insert(name.to_lowercase()) {
            continue;
        }
        out.push(AppEntry {
            name: name.to_string(),
            path: path.to_string_lossy().into_owned(),
        });
    }
}

#[tauri::command]
pub fn list_apps() -> Vec<AppEntry> {
    let mut seen = HashSet::new();
    let mut apps = Vec::new();
    for dir in start_menu_dirs() {
        walk(&dir, 0, &mut seen, &mut apps);
    }
    apps.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    apps.truncate(400);
    apps
}

#[tauri::command]
pub fn open_app(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut cmd = std::process::Command::new("cmd");
        cmd.args(["/C", "start", "", path.as_str()]);
        crate::quiet::hidden(&mut cmd)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        Err("Solo disponible en Windows".to_string())
    }
}

/// Abre una URL en el navegador predeterminado. Solo http/https y sin
/// caracteres que puedan romper el comando: Wen la invoca con enlaces
/// del contexto (p. ej. el repositorio de GitHub), nunca texto libre.
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    let url = url.trim();
    let valid = (url.starts_with("https://") || url.starts_with("http://"))
        && !url.chars().any(|c| c.is_whitespace() || c == '"' || c == '^' || c == '&' || c == '|');
    if !valid {
        return Err("URL no válida".to_string());
    }
    #[cfg(windows)]
    {
        let mut cmd = std::process::Command::new("cmd");
        cmd.args(["/C", "start", "", url]);
        crate::quiet::hidden(&mut cmd)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("Solo disponible en Windows".to_string())
    }
}

/// Busca un control por nombre en la ventana activa (accesibilidad de
/// Windows) y lo invoca. Sin captura de pantalla ni modelo de vision:
/// ligero y local. Devuelve el nombre exacto del control pulsado.
pub fn ui_click_by_name(target: &str) -> Result<String, String> {
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationInvokePattern, TreeScope_Descendants,
        UIA_InvokePatternId,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

    let target_norm = target.trim().to_lowercase();
    if target_norm.is_empty() {
        return Err("falta el nombre del control".into());
    }
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let automation: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| e.to_string())?;
        let hwnd = GetForegroundWindow();
        let root = automation
            .ElementFromHandle(hwnd)
            .map_err(|e| e.to_string())?;
        let condition = automation
            .CreateTrueCondition()
            .map_err(|e| e.to_string())?;
        let elements = root
            .FindAll(TreeScope_Descendants, &condition)
            .map_err(|e| e.to_string())?;
        let count = elements.Length().map_err(|e| e.to_string())?;
        let mut partial: Option<(String, windows::Win32::UI::Accessibility::IUIAutomationElement)> =
            None;
        for i in 0..count.min(2000) {
            let el = match elements.GetElement(i) {
                Ok(el) => el,
                Err(_) => continue,
            };
            let name = el.CurrentName().map(|n| n.to_string()).unwrap_or_default();
            let name_norm = name.trim().to_lowercase();
            if name_norm.is_empty() {
                continue;
            }
            if name_norm == target_norm {
                let pattern: IUIAutomationInvokePattern = el
                    .GetCurrentPatternAs(UIA_InvokePatternId)
                    .map_err(|_| format!("«{}» no se puede pulsar", name))?;
                pattern.Invoke().map_err(|e| e.to_string())?;
                return Ok(name);
            }
            if partial.is_none() && name_norm.contains(&target_norm) {
                partial = Some((name, el));
            }
        }
        if let Some((name, el)) = partial {
            let pattern: IUIAutomationInvokePattern = el
                .GetCurrentPatternAs(UIA_InvokePatternId)
                .map_err(|_| format!("«{}» no se puede pulsar", name))?;
            pattern.Invoke().map_err(|e| e.to_string())?;
            return Ok(name);
        }
        Err(format!("no encontre ningun control llamado «{}» en la ventana activa", target))
    }
}
