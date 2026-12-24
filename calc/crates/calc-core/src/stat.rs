//! Nomes de stat internados: comparar e indexar por número, não por texto.
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::sync::{Mutex, OnceLock};

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug, PartialOrd, Ord)]
pub struct StatId(pub u32);

/// Um nome internado. Vive o programa todo (a tabela só cresce, como antes).
struct Entry {
    name: Box<str>,
    hash: u64,
    id: u32,
    /// Para o stat `Condition:<X>`: o id de `<X>` (ver `StatId::condition`).
    cond: Option<u32>,
    multiplier: bool,
    /// Próximo da mesma casa da tabela de nomes.
    next: OnceLock<&'static Entry>,
}

const BUCKETS: usize = 1 << 15;
const BLOCK: usize = 1 << 10;
const BLOCKS: usize = 1 << 12;

type Link = OnceLock<&'static Entry>;

/// Leitura sem lock: as casas e os elos só são escritos uma vez (`OnceLock`). Quem cria um nome toma o `Mutex`.
struct Table {
    buckets: Box<[Link]>,
    by_id: Box<[OnceLock<Box<[Link]>>]>,
    count: Mutex<u32>,
}

fn table() -> &'static Table {
    static T: OnceLock<Table> = OnceLock::new();
    T.get_or_init(|| Table {
        buckets: (0..BUCKETS).map(|_| OnceLock::new()).collect(),
        by_id: (0..BLOCKS).map(|_| OnceLock::new()).collect(),
        count: Mutex::new(0),
    })
}

fn hash_of(name: &str) -> u64 {
    use std::hash::Hasher;
    let mut h = crate::fast::FastHasher::default();
    h.write(name.as_bytes());
    h.write_usize(name.len());
    h.finish()
}

impl Table {
    /// Procura o nome a partir de `link`; sem achar, devolve o elo vazio do fim.
    fn find<'a>(&'a self, name: &str, hash: u64) -> Result<&'static Entry, &'a Link> {
        let mut link: &'a Link = &self.buckets[hash as usize % BUCKETS];
        while let Some(&e) = link.get() {
            if e.hash == hash && *e.name == *name {
                return Ok(e);
            }
            link = &e.next;
        }
        Err(link)
    }

    fn intern(&self, name: &str) -> u32 {
        let hash = hash_of(name);
        if let Ok(e) = self.find(name, hash) {
            return e.id;
        }
        // A condição de `Condition:<X>` antes do lock, para não o tomar duas vezes.
        let cond = name.strip_prefix("Condition:").map(|c| self.intern(c));
        let mut count = self.count.lock().unwrap();
        let link = match self.find(name, hash) {
            Ok(e) => return e.id, // outra thread criou no meio tempo
            Err(link) => link,
        };
        let id = *count;
        let entry: &'static Entry = Box::leak(Box::new(Entry {
            name: name.into(),
            hash,
            id,
            cond,
            multiplier: name.starts_with("Multiplier:"),
            next: OnceLock::new(),
        }));
        let block = self.by_id[id as usize / BLOCK].get_or_init(|| (0..BLOCK).map(|_| OnceLock::new()).collect());
        // O número entra antes do nome: quem acha o nome já consegue ler o número.
        let _ = block[id as usize % BLOCK].set(entry);
        let _ = link.set(entry);
        *count += 1;
        id
    }

    fn entry(&self, id: u32) -> &'static Entry {
        self.by_id[id as usize / BLOCK].get().and_then(|b| b[id as usize % BLOCK].get()).expect("StatId sem nome")
    }
}

impl StatId {
    /// Id do nome (cria se não existe). Calcula o hash do nome: em código quente use a macro `stat!`.
    pub fn of(name: &str) -> StatId {
        StatId(table().intern(name))
    }

    /// Como `of(&format!(...))`, sem alocar quando o nome cabe em 96 bytes: `StatId::fmt(format_args!("{x}Max"))`.
    pub fn fmt(args: std::fmt::Arguments) -> StatId {
        struct Buffer {
            bytes: [u8; 96],
            len: usize,
        }
        impl std::fmt::Write for Buffer {
            fn write_str(&mut self, s: &str) -> std::fmt::Result {
                let end = self.len + s.len();
                self.bytes.get_mut(self.len..end).ok_or(std::fmt::Error)?.copy_from_slice(s.as_bytes());
                self.len = end;
                Ok(())
            }
        }
        let mut b = Buffer { bytes: [0; 96], len: 0 };
        match std::fmt::write(&mut b, args) {
            Ok(()) => match std::str::from_utf8(&b.bytes[..b.len]) {
                Ok(name) => StatId::of(name),
                Err(_) => StatId::of(&args.to_string()),
            },
            Err(_) => StatId::of(&args.to_string()),
        }
    }

    /// Para o stat de modificador `Condition:<X>` (a flag do PoB que liga uma condição): o id da condição `<X>`.
    pub fn condition(self) -> Option<StatId> {
        table().entry(self.0).cond.map(StatId)
    }

    /// O nome começa por `Multiplier:` (contador do PoB)?
    pub fn is_multiplier(self) -> bool {
        table().entry(self.0).multiplier
    }

    pub fn name(self) -> String {
        self.text().to_string()
    }

    /// O nome, sem copiar.
    pub fn text(self) -> &'static str {
        &table().entry(self.0).name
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
        s.serialize_str(self.text())
    }
}

impl<'de> Deserialize<'de> for StatId {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(StatId::of(&String::deserialize(d)?))
    }
}
