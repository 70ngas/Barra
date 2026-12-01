#[cfg(windows)]
use windows::core::HSTRING;
#[cfg(windows)]
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_SZ,
};

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APP_NAME: &str = "Barra";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_name_is_stable() {
        assert_eq!(APP_NAME, "Barra");
    }

    #[test]
    fn run_key_points_to_current_user_run() {
        assert!(RUN_KEY.contains("CurrentVersion"));
        assert!(RUN_KEY.ends_with("Run"));
    }

    #[test]
    fn command_line_is_quoted() {
        let cmd = command_line();
        assert!(cmd.starts_with('"') && cmd.ends_with('"'));
    }
}

fn command_line() -> String {
    let exe = std::env::current_exe()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    format!("\"{}\"", exe)
}

#[tauri::command]
pub fn is_autostart_enabled() -> bool {
    #[cfg(windows)]
    {
        unsafe {
            let mut key = HKEY::default();
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                &HSTRING::from(RUN_KEY),
                None,
                KEY_READ,
                &mut key,
            )
            .is_err()
            {
                return false;
            }
            let name = HSTRING::from(APP_NAME);
            let mut value_type = REG_SZ;
            let mut size: u32 = 0;
            let result = RegQueryValueExW(
                key,
                &name,
                None,
                Some(&mut value_type),
                None,
                Some(&mut size),
            );
            let _ = RegCloseKey(key);
            result.is_ok()
        }
    }

    #[cfg(not(windows))]
    {
        false
    }
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        unsafe {
            let mut key = HKEY::default();
            let opened = RegOpenKeyExW(
                HKEY_CURRENT_USER,
                &HSTRING::from(RUN_KEY),
                None,
                KEY_WRITE,
                &mut key,
            );
            if let Err(e) = opened.ok() {
                return Err(e.to_string());
            }
            let name = HSTRING::from(APP_NAME);
            let status = if enabled {
                let value = command_line();
                let bytes = value.encode_utf16().collect::<Vec<_>>();
                let mut raw = Vec::with_capacity(bytes.len() * 2);
                for unit in &bytes {
                    raw.extend_from_slice(&unit.to_le_bytes());
                }
                RegSetValueExW(key, &name, None, REG_SZ, Some(raw.as_slice()))
            } else {
                RegDeleteValueW(key, &name)
            };
            let _ = RegCloseKey(key);
            status.ok().map_err(|e| e.to_string())
        }
    }

    #[cfg(not(windows))]
    {
        let _ = enabled;
        Ok(())
    }
}
