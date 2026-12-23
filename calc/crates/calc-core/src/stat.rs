//! Nomes de stat internados: comparar e indexar por número, não por texto.
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug, PartialOrd, Ord)]
pub struct StatId(pub u32);

#[derive(Default)]
struct Table {
    names: Vec<String>,
    ids: HashMap<String, u32>,
    /// Para o stat `Condition:<X>`: o id de `<X>` (ver `StatId::condition`). Paralelo a `names`.
    conds: Vec<Option<u32>>,
}

impl Table {
    fn intern(&mut self, name: &str) -> u32 {
        if let Some(&id) = self.ids.get(name) {
            return id;
        }
        let cond = name.strip_prefix("Condition:").map(|c| self.intern(c));
        let id = self.names.len() as u32;
        self.names.push(name.to_string());
        self.conds.push(cond);
        self.ids.insert(name.to_string(), id);
        id
    }
}

fn table() -> &'static RwLock<Table> {
    static T: OnceLock<RwLock<Table>> = OnceLock::new();
    T.get_or_init(Default::default)
}

impl StatId {
    /// Id do nome (cria se não existe). Toma um lock: em código quente use a macro `stat!`.
    pub fn of(name: &str) -> StatId {
        if let Some(&id) = table().read().unwrap().ids.get(name) {
            return StatId(id);
        }
        StatId(table().write().unwrap().intern(name))
    }

    /// Para o stat de modificador `Condition:<X>` (a flag do PoB que liga uma condição): o id da condição `<X>`.
    pub fn condition(self) -> Option<StatId> {
        table().read().unwrap().conds[self.0 as usize].map(StatId)
    }

    /// O nome começa por `Multiplier:` (contador do PoB)?
    pub fn is_multiplier(self) -> bool {
        table().read().unwrap().names[self.0 as usize].starts_with("Multiplier:")
    }

    pub fn name(self) -> String {
        table().read().unwrap().names[self.0 as usize].clone()
    }
}

/// `stat!("Life")`: o id é resolvido uma vez por local de chamada.
#[macro_export]
macro_rules! stat {
    ($name:expr) => {{
        static ID: std::sync::OnceLock<$crate::StatId> = std::sync::OnceLock::new();
        *ID.get_or_init(|| $crate::StatId::of($name))
    }};
}

impl Serialize for StatId {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.name())
    }
}

impl<'de> Deserialize<'de> for StatId {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(StatId::of(&String::deserialize(d)?))
    }
}
