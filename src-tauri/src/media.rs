use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct MediaInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub is_playing: bool,
    pub app_name: String,
}

#[cfg(windows)]
fn clean_app_name(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("spotify") {
        "Spotify".into()
    } else if lower.contains("chrome") {
        "Chrome".into()
    } else if lower.contains("msedge") || lower.contains("edge") {
        "Edge".into()
    } else if lower.contains("firefox") {
        "Firefox".into()
    } else if lower.contains("vlc") {
        "VLC".into()
    } else if lower.contains("itunes") || lower.contains("applemusic") {
        "Apple Music".into()
    } else if lower.contains("tidal") {
        "Tidal".into()
    } else {
        raw.split('!')
            .next()
            .unwrap_or(raw)
            .split('.')
            .next()
            .unwrap_or("Multimedia")
            .to_string()
    }
}

#[cfg(windows)]
fn fetch_media_sync() -> Result<Option<MediaInfo>, String> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };

    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| e.to_string())?
        .join()
        .map_err(|e| e.to_string())?;

    let Ok(session) = manager.GetCurrentSession() else {
        return Ok(None);
    };

    let props = session
        .TryGetMediaPropertiesAsync()
        .map_err(|e| e.to_string())?
        .join()
        .map_err(|e| e.to_string())?;

    let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
    let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
    let album = props
        .AlbumTitle()
        .map(|s| s.to_string())
        .unwrap_or_default();

    if title.trim().is_empty() && artist.trim().is_empty() {
        return Ok(None);
    }

    let is_playing = session
        .GetPlaybackInfo()
        .and_then(|info| info.PlaybackStatus())
        .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
        .unwrap_or(false);

    let app_raw = session
        .SourceAppUserModelId()
        .map(|s| s.to_string())
        .unwrap_or_default();

    Ok(Some(MediaInfo {
        title,
        artist,
        album,
        is_playing,
        app_name: clean_app_name(&app_raw),
    }))
}

#[cfg(windows)]
fn control_media_sync(action: &str) -> Result<(), String> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;

    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| e.to_string())?
        .join()
        .map_err(|e| e.to_string())?;

    let session = manager.GetCurrentSession().map_err(|e| e.to_string())?;

    match action {
        "play_pause" => {
            session
                .TryTogglePlayPauseAsync()
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|e| e.to_string())?;
        }
        "next" => {
            session
                .TrySkipNextAsync()
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|e| e.to_string())?;
        }
        "prev" => {
            session
                .TrySkipPreviousAsync()
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|e| e.to_string())?;
        }
        _ => return Err("Acción multimedia desconocida".into()),
    }

    Ok(())
}

#[tauri::command]
pub async fn get_media_info() -> Result<Option<MediaInfo>, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(fetch_media_sync)
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        Ok(None)
    }
}

#[tauri::command]
pub async fn media_control(action: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || control_media_sync(&action))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = action;
        Err("Solo disponible en Windows".into())
    }
}
