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
        let mut partials: Vec<(String, windows::Win32::UI::Accessibility::IUIAutomationElement)> =
            Vec::new();
        for i in 0..count.min(2000) {
            let el = match elements.GetElement(i) {
                Ok(el) => el,
                Err(_) => continue,
            };
            let name = el.CurrentName().map(|n| n.to_string()).unwrap_or_default();
            let name_norm = name.trim().to_lowercase();
            if name_norm.is_empty()
                || el.CurrentIsOffscreen().map(|b| b.as_bool()).unwrap_or(false)
                || !el.CurrentIsEnabled().map(|b| b.as_bool()).unwrap_or(true)
            {
                continue;
            }
            if name_norm == target_norm {
                let pattern: IUIAutomationInvokePattern = el
                    .GetCurrentPatternAs(UIA_InvokePatternId)
                    .map_err(|_| format!("«{}» no se puede pulsar", name))?;
                pattern.Invoke().map_err(|e| e.to_string())?;
                return Ok(name);
            }
            if name_norm.contains(&target_norm) {
                partials.push((name, el));
            }
        }
        if partials.len() == 1 {
            let (name, el) = partials.into_iter().next().unwrap();
            let pattern: IUIAutomationInvokePattern = el
                .GetCurrentPatternAs(UIA_InvokePatternId)
                .map_err(|_| format!("«{}» no se puede pulsar", name))?;
            pattern.Invoke().map_err(|e| e.to_string())?;
            return Ok(name);
        }
        if partials.len() > 1 {
            let names: Vec<String> = partials.into_iter().map(|(n, _)| n).collect();
            return Err(format!(
                "hay varios controles que coinciden con «{}»: {}. No pulso ninguno; pide el nombre exacto",
                target,
                names.join(", ")
            ));
        }
        Err(format!("no encontre ningun control llamado «{}» en la ventana activa", target))
    }
}

/// Escribe texto en la ventana activa (SendInput Unicode).
pub fn ui_type_text(text: &str) -> Result<(), String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
        VIRTUAL_KEY,
    };
    let mut inputs: Vec<INPUT> = Vec::new();
    for unit in text.encode_utf16() {
        for up in [false, true] {
            inputs.push(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(0),
                        wScan: unit,
                        dwFlags: if up {
                            KEYEVENTF_UNICODE | KEYEVENTF_KEYUP
                        } else {
                            KEYEVENTF_UNICODE
                        },
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            });
        }
    }
    unsafe {
        let sent = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        if sent as usize == inputs.len() {
            Ok(())
        } else {
            Err("no se pudo escribir".into())
        }
    }
}

/// Pulsa una tecla o combinacion simple: enter, esc, tab, ctrl+s, alt+f4...
pub fn ui_press_key(combo: &str) -> Result<(), String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
        VK_CONTROL, VK_DELETE, VK_DOWN, VK_END, VK_ESCAPE, VK_F4, VK_HOME, VK_LEFT, VK_MENU,
        VK_RETURN, VK_RIGHT, VK_SHIFT, VK_SPACE, VK_TAB, VK_UP,
    };
    let mut keys: Vec<VIRTUAL_KEY> = Vec::new();
    for part in combo.to_lowercase().split('+') {
        let vk = match part.trim() {
            "ctrl" | "control" => VK_CONTROL,
            "alt" => VK_MENU,
            "shift" => VK_SHIFT,
            "enter" | "intro" => VK_RETURN,
            "esc" | "escape" => VK_ESCAPE,
            "tab" | "tabulador" => VK_TAB,
            "space" | "espacio" => VK_SPACE,
            "delete" | "supr" => VK_DELETE,
            "home" | "inicio" => VK_HOME,
            "end" | "fin" => VK_END,
            "up" | "arriba" => VK_UP,
            "down" | "abajo" => VK_DOWN,
            "left" | "izquierda" => VK_LEFT,
            "right" | "derecha" => VK_RIGHT,
            "f4" => VK_F4,
            s if s.len() == 1 => {
                let c = s.chars().next().unwrap().to_ascii_uppercase();
                VIRTUAL_KEY(c as u16)
            }
            other => return Err(format!("tecla no soportada: {}", other)),
        };
        keys.push(vk);
    }
    let mut inputs: Vec<INPUT> = Vec::new();
    for vk in &keys {
        inputs.push(INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT { wVk: *vk, wScan: 0, dwFlags: Default::default(), time: 0, dwExtraInfo: 0 },
            },
        });
    }
    for vk in keys.iter().rev() {
        inputs.push(INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT { wVk: *vk, wScan: 0, dwFlags: KEYEVENTF_KEYUP, time: 0, dwExtraInfo: 0 },
            },
        });
    }
    unsafe {
        let sent = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        if sent as usize == inputs.len() {
            Ok(())
        } else {
            Err("no se pudo pulsar".into())
        }
    }
}

/// Trae al frente la ventana cuyo titulo contenga el texto.
pub fn window_focus_by_title(target: &str) -> Result<String, String> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextW, IsWindowVisible, SetForegroundWindow,
    };
    struct Search {
        target: String,
        found: Option<(HWND, String)>,
    }
    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let search = &mut *(lparam.0 as *mut Search);
        if IsWindowVisible(hwnd).as_bool() {
            let mut buf = [0u16; 512];
            let len = GetWindowTextW(hwnd, &mut buf);
            if len > 0 {
                let title = String::from_utf16_lossy(&buf[..len as usize]);
                if title.to_lowercase().contains(&search.target) {
                    search.found = Some((hwnd, title));
                    return BOOL(0);
                }
            }
        }
        BOOL(1)
    }
    let mut search = Search { target: target.trim().to_lowercase(), found: None };
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut search as *mut Search as isize));
        match search.found {
            Some((hwnd, title)) => {
                let _ = SetForegroundWindow(hwnd);
                Ok(title)
            }
            None => Err(format!("no encontre ninguna ventana con «{}»", target)),
        }
    }
}

/// Lee la ventana activa: titulo y nombres de controles visibles.
/// Es la "vista" ligera de Wen, sin captura de pantalla.
pub fn screen_read() -> Result<String, String> {
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, TreeScope_Descendants,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let automation: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| e.to_string())?;
        // La ventana activa suele ser la propia Barra: buscar la primera
        // ventana visible que no sea Barra ni el escritorio.
        let hwnd = {
            use windows::core::BOOL;
            use windows::Win32::Foundation::{HWND, LPARAM};
            use windows::Win32::UI::WindowsAndMessaging::{
                EnumWindows, GetWindowTextW, IsWindowVisible,
            };
            struct Search { found: Option<HWND> }
            unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
                let search = &mut *(lparam.0 as *mut Search);
                if IsWindowVisible(hwnd).as_bool() {
                    let mut buf = [0u16; 512];
                    let len = GetWindowTextW(hwnd, &mut buf);
                    if len > 0 {
                        let title = String::from_utf16_lossy(&buf[..len as usize]).to_lowercase();
                        if !title.contains("barra") && title != "program manager" {
                            search.found = Some(hwnd);
                            return BOOL(0);
                        }
                    }
                }
                BOOL(1)
            }
            let mut search = Search { found: None };
            let _ = EnumWindows(Some(collect), LPARAM(&mut search as *mut Search as isize));
            search.found.unwrap_or_else(|| GetForegroundWindow())
        };
        let root = automation
            .ElementFromHandle(hwnd)
            .map_err(|e| e.to_string())?;
        let title = root.CurrentName().map(|n| n.to_string()).unwrap_or_default();
        let condition = automation.CreateTrueCondition().map_err(|e| e.to_string())?;
        let elements = root
            .FindAll(TreeScope_Descendants, &condition)
            .map_err(|e| e.to_string())?;
        let count = elements.Length().map_err(|e| e.to_string())?;
        let mut names: Vec<String> = Vec::new();
        for i in 0..count.min(2000) {
            if let Ok(el) = elements.GetElement(i) {
                let name = el.CurrentName().map(|n| n.to_string()).unwrap_or_default();
                let name = name.trim().to_string();
                if !name.is_empty() && name.len() <= 80 && !names.contains(&name) {
                    names.push(name);
                }
            }
            if names.len() >= 60 {
                break;
            }
        }
        Ok(format!("Ventana activa: {}. Controles visibles: {}", title, names.join(" | ")))
    }
}

/// Mueve un archivo a la papelera de reciclaje (recuperable), nunca
/// borrado definitivo.
pub fn recycle_file(path: &std::path::Path) -> Result<(), String> {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{
        SHFileOperationW, FO_DELETE, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_SILENT,
        SHFILEOPSTRUCTW,
    };
    let mut wide: Vec<u16> = path.to_string_lossy().encode_utf16().collect();
    wide.push(0);
    wide.push(0);
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: PCWSTR(wide.as_ptr()),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT).0 as u16,
        ..Default::default()
    };
    let result = unsafe { SHFileOperationW(&mut op) };
    if result == 0 && !op.fAnyOperationsAborted.as_bool() {
        Ok(())
    } else {
        Err(format!("no se pudo mover a la papelera (codigo {})", result))
    }
}

/// Cierra la ventana cuyo titulo contenga el texto (WM_CLOSE, como la X).
pub fn window_close_by_title(target: &str) -> Result<String, String> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextW, IsWindowVisible, PostMessageW, WM_CLOSE,
    };
    struct Search {
        target: String,
        found: Option<(HWND, String)>,
    }
    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let search = &mut *(lparam.0 as *mut Search);
        if IsWindowVisible(hwnd).as_bool() {
            let mut buf = [0u16; 512];
            let len = GetWindowTextW(hwnd, &mut buf);
            if len > 0 {
                let title = String::from_utf16_lossy(&buf[..len as usize]);
                if title.to_lowercase().contains(&search.target) {
                    search.found = Some((hwnd, title));
                    return BOOL(0);
                }
            }
        }
        BOOL(1)
    }
    let mut search = Search { target: target.trim().to_lowercase(), found: None };
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut search as *mut Search as isize));
        match search.found {
            Some((hwnd, title)) => {
                PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0))
                    .map_err(|e| e.to_string())?;
                Ok(title)
            }
            None => Err(format!("no encontre ninguna ventana con «{}»", target)),
        }
    }
}
