use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct MonitorInfo {
    pub id: i32,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub primary: bool,
}

#[cfg(windows)]
#[cfg(windows)]
use windows::Win32::Foundation::{LPARAM, RECT};
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

unsafe extern "system" fn enum_cb(
    hmonitor: windows::Win32::Graphics::Gdi::HMONITOR,
    _hdc: windows::Win32::Graphics::Gdi::HDC,
    _rect: *mut RECT,
    data: LPARAM,
) -> windows::core::BOOL {
    let list = &mut *(data.0 as *mut Vec<MonitorInfo>);
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if GetMonitorInfoW(hmonitor, &mut info).as_bool() {
        let r = info.rcMonitor;
        let width = r.right - r.left;
        let height = r.bottom - r.top;
        let primary = (info.dwFlags & 1) != 0;
        let id = list.len() as i32;
        list.push(MonitorInfo {
            id,
            name: format!("Monitor {}", id + 1),
            x: r.left,
            y: r.top,
            width,
            height,
            primary,
        });
    }
    windows::core::BOOL(1)
}

#[tauri::command]
pub fn list_monitors() -> Vec<MonitorInfo> {
    #[cfg(windows)]
    {
        let mut list = Vec::new();
        unsafe {
            let _ = EnumDisplayMonitors(
                None,
                None,
                Some(enum_cb),
                LPARAM(&mut list as *mut Vec<MonitorInfo> as isize),
            );
        }
        if list.is_empty() {
            list.push(MonitorInfo {
                id: 0,
                name: "Monitor 1".into(),
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
                primary: true,
            });
        }
        list
    }

    #[cfg(not(windows))]
    {
        vec![MonitorInfo {
            id: 0,
            name: "Monitor 1".into(),
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            primary: true,
        }]
    }
}

/// Devuelve el rect del monitor donde está la ventana principal, o el elegido por índice.
#[tauri::command]
pub fn get_monitor_rect(window: tauri::Window, index: Option<i32>) -> MonitorInfo {
    let monitors = list_monitors();
    #[cfg(windows)]
    {
        let chosen = if let Some(i) = index {
            monitors
                .get(i as usize)
                .cloned()
                .unwrap_or_else(|| monitors[0].clone())
        } else {
            let h = unsafe {
                MonitorFromWindow(window.hwnd().unwrap_or_default(), MONITOR_DEFAULTTONEAREST)
            };
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            unsafe {
                let _ = GetMonitorInfoW(h, &mut info);
            }
            let r = info.rcMonitor;
            monitors
                .iter()
                .find(|m| m.x == r.left && m.y == r.top)
                .cloned()
                .unwrap_or_else(|| monitors[0].clone())
        };
        chosen
    }

    #[cfg(not(windows))]
    {
        monitors
            .get(index.unwrap_or(0) as usize)
            .cloned()
            .unwrap_or_else(|| monitors[0].clone())
    }
}

/// Comprueba si la ventana activa cubre por completo el monitor indicado.
#[tauri::command]
pub fn is_fullscreen_on_monitor(index: i32) -> Result<bool, String> {
    #[cfg(windows)]
    {
        let monitors = list_monitors();
        let Some(monitor) = monitors.get(index as usize) else {
            return Ok(false);
        };
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return Ok(false);
            }
            let mut class = [0u16; 256];
            let len =
                windows::Win32::UI::WindowsAndMessaging::GetClassNameW(hwnd, &mut class) as usize;
            let class_name = String::from_utf16_lossy(&class[..len]);
            if matches!(
                class_name.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return Ok(false);
            }
            let mut rect = RECT::default();
            windows::Win32::UI::WindowsAndMessaging::GetWindowRect(hwnd, &mut rect)
                .map_err(|e| e.to_string())?;
            let covers = rect.left <= monitor.x + 2
                && rect.top <= monitor.y + 2
                && rect.right >= monitor.x + monitor.width - 2
                && rect.bottom >= monitor.y + monitor.height - 2;
            if !covers {
                return Ok(false);
            }
            let style = windows::Win32::UI::WindowsAndMessaging::GetWindowLongPtrW(
                hwnd,
                windows::Win32::UI::WindowsAndMessaging::GWL_STYLE,
            ) as u32;
            return Ok((style & 0x80000000) != 0 || (style & 0x00C00000) == 0);
        }
    }

    #[cfg(not(windows))]
    {
        let _ = index;
        Ok(false)
    }
}
