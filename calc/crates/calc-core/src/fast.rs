//! Peças de velocidade que não mudam resultado: um hash rápido e índices montados uma vez sobre os dados do jogo.
use std::hash::{BuildHasherDefault, Hasher};
use std::sync::OnceLock;

/// Hash multiplicativo (o do rustc). Serve para chaves internas, onde não há quem escolha chaves para colidir.
#[derive(Default, Clone, Copy)]
pub struct FastHasher(u64);

impl FastHasher {
    #[inline]
    fn mix(&mut self, v: u64) {
        self.0 = (self.0.rotate_left(5) ^ v).wrapping_mul(0x517c_c1b7_2722_0a95);
    }
}

impl Hasher for FastHasher {
    #[inline]
    fn write(&mut self, bytes: &[u8]) {
        let mut chunks = bytes.chunks_exact(8);
        for c in &mut chunks {
            self.mix(u64::from_le_bytes([c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]]));
        }
        let rest = chunks.remainder();
        if !rest.is_empty() {
            let mut last = [0u8; 8];
            last[..rest.len()].copy_from_slice(rest);
            self.mix(u64::from_le_bytes(last));
        }
    }
    #[inline]
    fn write_u8(&mut self, v: u8) {
        self.mix(v as u64);
    }
    #[inline]
    fn write_u32(&mut self, v: u32) {
        self.mix(v as u64);
    }
    #[inline]
    fn write_u64(&mut self, v: u64) {
        self.mix(v);
    }
    #[inline]
    fn write_usize(&mut self, v: usize) {
        self.mix(v as u64);
    }
    /// A tabela usa os bits altos e os baixos: a rotação leva os bons (altos) também para baixo.
    #[inline]
    fn finish(&self) -> u64 {
        self.0.rotate_left(26)
    }
}

pub type FastState = BuildHasherDefault<FastHasher>;
/// `HashMap` com o hash rápido. Cria-se com `default()`.
pub type FastMap<K, V> = std::collections::HashMap<K, V, FastState>;
pub type FastSet<K> = std::collections::HashSet<K, FastState>;

/// Valor derivado dos dados do jogo, montado no primeiro uso. Os dados não mudam depois de carregados; uma cópia
/// deles começa sem o valor, para que alterar a cópia antes do uso continue certo.
#[derive(Debug)]
pub struct Lazy<T>(OnceLock<T>);

impl<T> Default for Lazy<T> {
    fn default() -> Self {
        Lazy(OnceLock::new())
    }
}

impl<T> Clone for Lazy<T> {
    fn clone(&self) -> Self {
        Lazy::default()
    }
}

impl<T> Lazy<T> {
    pub fn get(&self, make: impl FnOnce() -> T) -> &T {
        self.0.get_or_init(make)
    }
}

/// Nome -> chaves da tabela de origem, já na ordem em que a busca devolve.
pub type KeyIndex = FastMap<String, Vec<String>>;

/// Monta um índice: `names` diz sob quais nomes cada entrada fica; a ordem dentro de um nome é a do id.
pub fn index_by<'a, T: 'a>(
    entries: impl Iterator<Item = (&'a String, &'a T)>,
    id: impl Fn(&T) -> &str,
    name: impl Fn(&T) -> Option<String>,
) -> KeyIndex {
    let mut found: FastMap<String, Vec<(&str, &String)>> = FastMap::default();
    for (key, entry) in entries {
        if let Some(n) = name(entry) {
            found.entry(n).or_default().push((id(entry), key));
        }
    }
    found
        .into_iter()
        .map(|(n, mut list)| {
            list.sort();
            (n, list.into_iter().map(|(_, k)| k.clone()).collect())
        })
        .collect()
}

/// Valor partilhado que se copia ao ser alterado (`Arc` com escrita por `make_mut`): clonar é contar uma referência.
#[derive(Debug, Default, PartialEq)]
pub struct Shared<T>(std::sync::Arc<T>);

impl<T> Clone for Shared<T> {
    fn clone(&self) -> Self {
        Shared(self.0.clone())
    }
}

impl<T> std::ops::Deref for Shared<T> {
    type Target = T;
    #[inline]
    fn deref(&self) -> &T {
        &self.0
    }
}

impl<T: Clone> std::ops::DerefMut for Shared<T> {
    #[inline]
    fn deref_mut(&mut self) -> &mut T {
        std::sync::Arc::make_mut(&mut self.0)
    }
}

impl<T> From<T> for Shared<T> {
    fn from(v: T) -> Self {
        Shared(std::sync::Arc::new(v))
    }
}

impl<T: Clone> Shared<T> {
    /// O valor, sem copiar quando este é o único dono.
    pub fn into_inner(self) -> T {
        std::sync::Arc::try_unwrap(self.0).unwrap_or_else(|a| (*a).clone())
    }
}

impl<A, T: FromIterator<A>> FromIterator<A> for Shared<T> {
    fn from_iter<I: IntoIterator<Item = A>>(iter: I) -> Self {
        Shared::from(T::from_iter(iter))
    }
}
