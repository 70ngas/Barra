use chrono::{Local, NaiveDate, NaiveDateTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::Command;

const REDIRECT: &str = "http://127.0.0.1:7834";
const SCOPE: &str = "https://www.googleapis.com/auth/calendar.readonly%20https://www.googleapis.com/auth/calendar.events";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CalendarConfig {
    pub client_id: String,
    pub client_secret: String,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: i64,
    pub ics_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarEvent {
    pub title: String,
    pub start: String,
    pub all_day: bool,
}

fn config_path() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    PathBuf::from(base).join("barra").join("calendar.json")
}

fn write_config(cfg: &CalendarConfig) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

pub fn load_config() -> CalendarConfig {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str::<CalendarConfig>(&s).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub fn load_calendar_config() -> CalendarConfig {
    load_config()
}

#[tauri::command]
pub fn save_calendar_credentials(client_id: String, client_secret: String) -> Result<(), String> {
    let mut cfg = load_config();
    cfg.client_id = client_id;
    cfg.client_secret = client_secret;
    write_config(&cfg)
}

#[tauri::command]
pub fn save_calendar_ics_url(url: String) -> Result<(), String> {
    let mut cfg = load_config();
    cfg.ics_url = url;
    write_config(&cfg)
}

fn auth_url(client_id: &str) -> String {
    format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&access_type=offline&prompt=consent",
        client_id, REDIRECT, SCOPE
    )
}

fn code_from_request(request: &str) -> Option<String> {
    let first = request.lines().next()?;
    let path = first.split_whitespace().nth(1)?;
    let full = format!("http://localhost{}", path);
    let parsed = reqwest::Url::parse(&full).ok()?;
    parsed
        .query_pairs()
        .find(|(key, _)| key == "code")
        .map(|(_, value)| value.into_owned())
}

async fn exchange_code(cfg: &CalendarConfig, code: &str) -> Result<(String, String, i64), String> {
    let client = reqwest::Client::new();
    let response = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("code", code),
            ("client_id", cfg.client_id.as_str()),
            ("client_secret", cfg.client_secret.as_str()),
            ("redirect_uri", REDIRECT),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: Value = response.json().await.map_err(|e| e.to_string())?;
    if let Some(error) = body["error"].as_str() {
        return Err(format!("Google: {}", error));
    }
    Ok((
        body["access_token"].as_str().unwrap_or("").to_string(),
        body["refresh_token"].as_str().unwrap_or("").to_string(),
        Utc::now().timestamp() + body["expires_in"].as_i64().unwrap_or(3600),
    ))
}

async fn refresh_access(cfg: &CalendarConfig) -> Result<(String, i64), String> {
    let client = reqwest::Client::new();
    let response = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", cfg.client_id.as_str()),
            ("client_secret", cfg.client_secret.as_str()),
            ("refresh_token", cfg.refresh_token.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: Value = response.json().await.map_err(|e| e.to_string())?;
    if let Some(error) = body["error"].as_str() {
        return Err(format!("Google: {}", error));
    }
    Ok((
        body["access_token"].as_str().unwrap_or("").to_string(),
        Utc::now().timestamp() + body["expires_in"].as_i64().unwrap_or(3600),
    ))
}

#[tauri::command]
pub async fn connect_google_calendar() -> Result<String, String> {
    let cfg = load_config();
    if cfg.client_id.trim().is_empty() || cfg.client_secret.trim().is_empty() {
        return Err("Faltan Client ID o Client Secret".into());
    }

    let listener = TcpListener::bind("127.0.0.1:7834")
        .map_err(|e| format!("No se pudo abrir el puerto local: {}", e))?;
    let url = auth_url(&cfg.client_id);
    let mut cmd = Command::new("cmd");
    cmd.args(["/C", "start", "", url.as_str()]);
    let browser = crate::quiet::hidden(&mut cmd).spawn();

    let waiting = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let (mut stream, _) = listener.accept().map_err(|e| e.to_string())?;
        let mut buffer = [0u8; 8192];
        let size = stream.read(&mut buffer).map_err(|e| e.to_string())?;
        let request = String::from_utf8_lossy(&buffer[..size]);
        let code = code_from_request(&request)
            .ok_or_else(|| "Google no devolvió un código".to_string())?;
        let html = "<html><body style='font:14px Segoe UI;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0'><div>Cerrado. Vuelve a la barra.</div></body></html>";
        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            html.len(),
            html
        );
        let _ = stream.write_all(response.as_bytes());
        Ok(code)
    });

    if browser.is_err() {
        return Err("No se pudo abrir el navegador".into());
    }
    let code = waiting.await.map_err(|e| e.to_string())??;
    let (access, refresh, expiry) = exchange_code(&cfg, &code).await?;

    let mut updated = cfg;
    updated.access_token = access;
    updated.refresh_token = refresh;
    updated.expires_at = expiry;
    write_config(&updated)?;
    Ok("Google Calendar conectado".into())
}

async fn fetch_google(mut cfg: CalendarConfig) -> Result<Option<CalendarEvent>, String> {
    let now = Utc::now().timestamp();
    if cfg.expires_at > 0 && now >= cfg.expires_at - 60 {
        let (token, expiry) = refresh_access(&cfg).await?;
        cfg.access_token = token;
        cfg.expires_at = expiry;
        write_config(&cfg)?;
    }

    let time_min = Utc::now().to_rfc3339();
    let url = format!(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin={}&maxResults=1",
        time_min
    );
    let client = reqwest::Client::new();
    let response = client
        .get(&url)
        .bearer_auth(&cfg.access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: Value = response.json().await.map_err(|e| e.to_string())?;
    if let Some(error) = body["error"]["message"].as_str() {
        return Err(format!("Google: {}", error));
    }

    let item = match body["items"].get(0) {
        Some(value) => value,
        None => return Ok(None),
    };
    let title = item["summary"]
        .as_str()
        .unwrap_or("(sin título)")
        .to_string();
    let date_time = item["start"]["dateTime"].as_str();
    let all_day = date_time.is_none();
    let start = date_time
        .or_else(|| item["start"]["date"].as_str())
        .unwrap_or("")
        .to_string();

    Ok(Some(CalendarEvent {
        title,
        start,
        all_day,
    }))
}

fn unfold_ics(text: &str) -> String {
    let mut out = String::new();
    for line in text.lines() {
        if line.starts_with(' ') || line.starts_with('\t') {
            out.push_str(line.trim_start());
        } else {
            if !out.is_empty() {
                out.push('\n');
            }
            out.push_str(line);
        }
    }
    out
}

fn parse_ics_time(value: &str) -> Option<(i64, String, bool)> {
    let clean = value.trim();
    if clean.len() == 8 {
        let date = NaiveDate::parse_from_str(clean, "%Y%m%d").ok()?;
        let naive = date.and_hms_opt(0, 0, 0)?;
        let timestamp = Local.from_local_datetime(&naive).single()?.timestamp();
        return Some((timestamp, date.format("%Y-%m-%d").to_string(), true));
    }
    if clean.len() < 15 {
        return None;
    }
    let naive = NaiveDateTime::parse_from_str(&clean[..15], "%Y%m%dT%H%M%S").ok()?;
    if clean.ends_with('Z') {
        let datetime = Utc.from_utc_datetime(&naive);
        Some((datetime.timestamp(), datetime.to_rfc3339(), false))
    } else {
        let timestamp = Local.from_local_datetime(&naive).single()?.timestamp();
        Some((
            timestamp,
            naive.format("%Y-%m-%dT%H:%M:%S").to_string(),
            false,
        ))
    }
}

fn parse_ics(text: &str) -> Vec<(i64, String, String, bool)> {
    let unfolded = unfold_ics(&text.replace("\r\n", "\n"));
    let mut events = Vec::new();
    let mut inside = false;
    let mut summary = String::new();
    let mut start = None;
    for line in unfolded.lines() {
        match line {
            "BEGIN:VEVENT" => {
                inside = true;
                summary.clear();
                start = None;
            }
            "END:VEVENT" => {
                if inside {
                    if let Some((timestamp, iso, all_day)) = start.take() {
                        let title = if summary.is_empty() {
                            "(sin título)".to_string()
                        } else {
                            summary.clone()
                        };
                        events.push((timestamp, title, iso, all_day));
                    }
                }
                inside = false;
            }
            _ => {
                if !inside {
                    continue;
                }
                if let Some(rest) = line.strip_prefix("SUMMARY") {
                    if let Some(value) = rest.strip_prefix(':') {
                        summary = value.trim().to_string();
                    }
                } else if let Some(rest) = line.strip_prefix("DTSTART") {
                    if let Some((_, value)) = rest.split_once(':') {
                        start = parse_ics_time(value);
                    }
                }
            }
        }
    }
    events
}

async fn fetch_ics(url: &str) -> Result<Option<CalendarEvent>, String> {
    let client = reqwest::Client::new();
    let response = client.get(url).send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("HTTP {}", status));
    }
    let now = Utc::now().timestamp();
    let mut events: Vec<_> = parse_ics(&text)
        .into_iter()
        .filter(|(timestamp, _, _, _)| *timestamp >= now)
        .collect();
    events.sort_by_key(|event| event.0);
    match events.into_iter().next() {
        Some((_, title, start, all_day)) => Ok(Some(CalendarEvent {
            title,
            start,
            all_day,
        })),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn get_next_event() -> Result<Option<CalendarEvent>, String> {
    let cfg = load_config();
    let mut error = String::new();
    if !cfg.access_token.is_empty() {
        match fetch_google(cfg.clone()).await {
            Ok(event) => return Ok(event),
            Err(e) => error = e,
        }
    }
    if !cfg.ics_url.trim().is_empty() {
        match fetch_ics(cfg.ics_url.trim()).await {
            Ok(event) => return Ok(event),
            Err(e) => {
                if !error.is_empty() {
                    error.push_str(" | ");
                }
                error.push_str(&format!("iCal: {}", e));
            }
        }
    }
    if error.is_empty() {
        Ok(None)
    } else {
        Err(error)
    }
}

#[tauri::command]
pub async fn create_calendar_event(title: String, start: String) -> Result<String, String> {
    let mut cfg = load_config();
    if cfg.access_token.is_empty() {
        return Err("Conecta Google Calendar primero".into());
    }

    let now = Utc::now().timestamp();
    if cfg.expires_at > 0 && now >= cfg.expires_at - 60 {
        let (token, expiry) = refresh_access(&cfg).await?;
        cfg.access_token = token;
        cfg.expires_at = expiry;
        write_config(&cfg)?;
    }

    let parsed = chrono::DateTime::parse_from_rfc3339(&start)
        .map_err(|e| format!("Fecha no válida: {}", e))?;
    let end = parsed + chrono::Duration::hours(1);
    let body = serde_json::json!({
        "summary": title,
        "start": { "dateTime": parsed.to_rfc3339() },
        "end": { "dateTime": end.to_rfc3339() }
    });

    let client = reqwest::Client::new();
    let response = client
        .post("https://www.googleapis.com/calendar/v3/calendars/primary/events")
        .bearer_auth(&cfg.access_token)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let detail: String = text.chars().take(200).collect();
        return Err(format!("Google {}: {}", status, detail));
    }
    Ok("Evento creado en Google Calendar".into())
}
