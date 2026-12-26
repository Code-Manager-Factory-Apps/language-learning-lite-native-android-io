//! App-private SQLite backend for the shared portable storage contract.
//!
//! Integration requirement for the crate owner: add `rusqlite` with bundled
//! SQLite to src-tauri/Cargo.toml, register these functions as Tauri commands,
//! and initialize `StorageDb` from `AppHandle::path().app_data_dir()`. Every
//! value in a query is bound; no record data is interpolated into SQL.

use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{fs, path::{Path, PathBuf}};

pub const SCHEMA_VERSION: u32 = 1;
const MAX_RECORD_BYTES: usize = 256 * 1024;
const MAX_BUNDLE_BYTES: usize = 8 * 1024 * 1024;
const MAX_RECORDS: usize = 50_000;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StoredRecord {
    pub id: String,
    pub updated_at: String,
    pub data: Value,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortableBundle {
    pub schema_version: u32,
    pub app_id: String,
    pub exported_at: String,
    pub records: Vec<StoredRecord>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportMode { Merge, Replace }

pub struct StorageDb { path: PathBuf, app_id: String }

impl StorageDb {
    pub fn open(app_data_dir: &Path, app_id: impl Into<String>) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir).map_err(|e| format!("Could not create app data folder: {e}"))?;
        let db = Self { path: app_data_dir.join("language-learning-lite.sqlite3"), app_id: app_id.into() };
        let mut connection = db.connect()?;
        db.migrate(&mut connection)?;
        Ok(db)
    }

    fn connect(&self) -> Result<Connection, String> {
        let connection = Connection::open(&self.path).map_err(|e| format!("Could not open private storage: {e}"))?;
        connection.pragma_update(None, "foreign_keys", "ON").map_err(sql_error)?;
        connection.busy_timeout(std::time::Duration::from_secs(5)).map_err(sql_error)?;
        Ok(connection)
    }

    fn migrate(&self, connection: &mut Connection) -> Result<(), String> {
        let tx = connection.transaction().map_err(sql_error)?;
        let version: u32 = tx.pragma_query_value(None, "user_version", |row| row.get(0)).map_err(sql_error)?;
        if version > SCHEMA_VERSION { return Err("Saved progress uses a newer unsupported schema.".into()); }
        if version < 1 {
            tx.execute_batch("CREATE TABLE records (id TEXT PRIMARY KEY NOT NULL, updated_at TEXT NOT NULL, data_json TEXT NOT NULL); CREATE TABLE metadata (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);")
                .map_err(sql_error)?;
            tx.pragma_update(None, "user_version", SCHEMA_VERSION).map_err(sql_error)?;
        }
        tx.commit().map_err(sql_error)
    }

    pub fn list(&self) -> Result<Vec<StoredRecord>, String> {
        let connection = self.connect()?;
        let mut statement = connection.prepare("SELECT id, updated_at, data_json FROM records ORDER BY id").map_err(sql_error)?;
        let rows = statement.query_map([], decode_record).map_err(sql_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(sql_error)
    }

    pub fn get(&self, id: &str) -> Result<Option<StoredRecord>, String> {
        validate_id(id)?;
        self.connect()?.query_row("SELECT id, updated_at, data_json FROM records WHERE id = ?1", params![id], decode_record)
            .optional().map_err(sql_error)
    }

    pub fn upsert(&self, id: &str, data: Value, updated_at: &str) -> Result<StoredRecord, String> {
        validate_id(id)?; validate_data(&data)?; validate_timestamp(updated_at)?;
        let encoded = serde_json::to_string(&data).map_err(sql_error)?;
        let mut connection = self.connect()?;
        let tx = connection.transaction().map_err(sql_error)?;
        let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM records WHERE id = ?1)", params![id], |r| r.get(0)).map_err(sql_error)?;
        if !exists {
            let count: usize = tx.query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0)).map_err(sql_error)?;
            if count >= MAX_RECORDS { return Err("Storage record limit reached. Existing records were kept.".into()); }
        }
        tx.execute("INSERT INTO records (id, updated_at, data_json) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at, data_json=excluded.data_json", params![id, updated_at, encoded]).map_err(sql_error)?;
        tx.commit().map_err(sql_error)?;
        Ok(StoredRecord { id: id.into(), updated_at: updated_at.into(), data })
    }

    pub fn remove(&self, id: &str) -> Result<bool, String> {
        validate_id(id)?;
        let changed = self.connect()?.execute("DELETE FROM records WHERE id = ?1", params![id]).map_err(sql_error)?;
        Ok(changed != 0)
    }

    pub fn export_bundle(&self, exported_at: String) -> Result<PortableBundle, String> {
        validate_timestamp(&exported_at)?;
        Ok(PortableBundle { schema_version: SCHEMA_VERSION, app_id: self.app_id.clone(), exported_at, records: self.list()? })
    }

    pub fn import_bundle(&self, bundle: &PortableBundle, mode: ImportMode) -> Result<usize, String> {
        validate_bundle(bundle, &self.app_id)?;
        let mut connection = self.connect()?;
        let tx = connection.transaction().map_err(sql_error)?;
        import_tx(&tx, bundle, mode)?;
        tx.commit().map_err(sql_error)?;
        Ok(bundle.records.len())
    }
}

fn import_tx(tx: &Transaction<'_>, bundle: &PortableBundle, mode: ImportMode) -> Result<(), String> {
    if matches!(mode, ImportMode::Replace) { tx.execute("DELETE FROM records", []).map_err(sql_error)?; }
    for record in &bundle.records {
        let old: Option<String> = tx.query_row("SELECT updated_at FROM records WHERE id = ?1", params![record.id], |r| r.get(0)).optional().map_err(sql_error)?;
        if matches!(mode, ImportMode::Replace) || old.as_ref().map(|timestamp| record.updated_at > *timestamp).unwrap_or(true) {
            let json = serde_json::to_string(&record.data).map_err(sql_error)?;
            tx.execute("INSERT INTO records (id, updated_at, data_json) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at, data_json=excluded.data_json", params![record.id, record.updated_at, json]).map_err(sql_error)?;
        }
    }
    let count: usize = tx.query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0)).map_err(sql_error)?;
    if count > MAX_RECORDS { return Err("Storage record limit reached. Existing records were kept.".into()); }
    Ok(())
}

fn decode_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<StoredRecord> {
    let id: String = row.get(0)?;
    let updated_at: String = row.get(1)?;
    let data_json: String = row.get(2)?;
    let data = serde_json::from_str(&data_json).map_err(|e| rusqlite::Error::FromSqlConversionFailure(2, rusqlite::types::Type::Text, Box::new(e)))?;
    Ok(StoredRecord { id, updated_at, data })
}

fn validate_bundle(bundle: &PortableBundle, app_id: &str) -> Result<(), String> {
    if bundle.schema_version != SCHEMA_VERSION { return Err("Bundle schema version is unsupported.".into()); }
    if bundle.app_id != app_id { return Err("Bundle belongs to a different app.".into()); }
    validate_timestamp(&bundle.exported_at)?;
    if serde_json::to_vec(bundle).map_err(sql_error)?.len() > MAX_BUNDLE_BYTES { return Err("Bundle exceeds the import size limit.".into()); }
    if bundle.records.len() > MAX_RECORDS { return Err("Bundle has too many records.".into()); }
    let mut ids = std::collections::HashSet::new();
    for record in &bundle.records {
        validate_id(&record.id)?; validate_timestamp(&record.updated_at)?; validate_data(&record.data)?;
        if !ids.insert(&record.id) { return Err("Bundle contains duplicate record ids.".into()); }
    }
    Ok(())
}

fn validate_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 128 || !id.chars().all(|c| c.is_alphanumeric() || "._:-".contains(c)) || !id.chars().next().map(char::is_alphanumeric).unwrap_or(false) {
        return Err("Record id is invalid.".into());
    }
    Ok(())
}

fn validate_timestamp(value: &str) -> Result<(), String> {
    let bytes = value.as_bytes();
    let base_shape = bytes.len() == 20 || (bytes.len() >= 22 && bytes.len() <= 30 && bytes[19] == b'.');
    let separators = bytes.len() >= 20 && bytes[4] == b'-' && bytes[7] == b'-' && bytes[10] == b'T'
        && bytes[13] == b':' && bytes[16] == b':' && bytes.last() == Some(&b'Z');
    let digits = bytes.iter().enumerate().all(|(index, byte)| {
        matches!(index, 4 | 7 | 10 | 13 | 16 | 19) || *byte == b'Z' || byte.is_ascii_digit()
    });
    if !base_shape || !separators || !digits {
        return Err("Record timestamp is invalid.".into());
    }
    Ok(())
}

fn validate_data(data: &Value) -> Result<(), String> {
    if !data.is_object() { return Err("Record data must be an object.".into()); }
    if serde_json::to_vec(data).map_err(sql_error)?.len() > MAX_RECORD_BYTES { return Err("Record exceeds the storage size limit.".into()); }
    Ok(())
}

fn sql_error(error: impl std::fmt::Display) -> String { format!("Storage operation failed: {error}") }
