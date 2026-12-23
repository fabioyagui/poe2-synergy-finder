//! Leitor de XML pequeno, só o que o arquivo de build do PoB usa: elementos, atributos, texto, comentários,
//! CDATA, declaração `<?xml ?>` e as entidades padrão. Não valida nem conhece namespaces.

#[derive(Debug, Default, Clone)]
pub struct Node {
    pub name: String,
    pub attrs: Vec<(String, String)>,
    pub children: Vec<Node>,
    /// Texto direto do elemento (os pedaços entre os filhos, concatenados).
    pub text: String,
}

impl Node {
    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str())
    }

    pub fn child(&self, name: &str) -> Option<&Node> {
        self.children.iter().find(|c| c.name == name)
    }

    pub fn all<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a Node> + 'a {
        self.children.iter().filter(move |c| c.name == name)
    }
}

struct Reader<'a> {
    s: &'a [u8],
    i: usize,
}

fn is_name(c: u8) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-' | b'.' | b':') || c >= 0x80
}

pub fn unescape(raw: &str) -> String {
    if !raw.contains('&') {
        return raw.to_string();
    }
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(pos) = rest.find('&') {
        out.push_str(&rest[..pos]);
        rest = &rest[pos..];
        let end = rest.find(';').filter(|&e| e <= 10);
        let replaced = end.and_then(|e| {
            let name = &rest[1..e];
            let ch = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                _ => name
                    .strip_prefix("#x")
                    .or_else(|| name.strip_prefix("#X"))
                    .map(|h| u32::from_str_radix(h, 16))
                    .or_else(|| name.strip_prefix('#').map(|d| d.parse::<u32>()))
                    .and_then(|n| n.ok())
                    .and_then(char::from_u32),
            };
            ch.map(|c| (c, e))
        });
        match replaced {
            Some((c, e)) => {
                out.push(c);
                rest = &rest[e + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

impl<'a> Reader<'a> {
    fn err<T>(&self, what: &str) -> Result<T, String> {
        let line = self.s[..self.i.min(self.s.len())].iter().filter(|&&c| c == b'\n').count() + 1;
        Err(format!("XML inválido na linha {line}: {what}"))
    }

    fn starts(&self, pat: &str) -> bool {
        self.s[self.i..].starts_with(pat.as_bytes())
    }

    fn skip_until(&mut self, pat: &str) -> Result<&'a str, String> {
        let hay = &self.s[self.i..];
        match hay.windows(pat.len()).position(|w| w == pat.as_bytes()) {
            Some(p) => {
                let text = std::str::from_utf8(&hay[..p]).map_err(|e| e.to_string())?;
                self.i += p + pat.len();
                Ok(text)
            }
            None => self.err(&format!("falta `{pat}`")),
        }
    }

    fn skip_ws(&mut self) {
        while self.i < self.s.len() && self.s[self.i].is_ascii_whitespace() {
            self.i += 1;
        }
    }

    fn name(&mut self) -> Result<String, String> {
        let start = self.i;
        while self.i < self.s.len() && is_name(self.s[self.i]) {
            self.i += 1;
        }
        if start == self.i {
            return self.err("nome esperado");
        }
        Ok(String::from_utf8_lossy(&self.s[start..self.i]).into_owned())
    }

    /// Lê um elemento a partir de `<nome`. Sem recursão: builds grandes não estouram a pilha.
    fn element(&mut self) -> Result<Node, String> {
        let mut stack: Vec<Node> = Vec::new();
        loop {
            // Aqui `self.i` está logo depois de um `<` de abertura.
            let mut node = Node { name: self.name()?, ..Node::default() };
            let closed = loop {
                self.skip_ws();
                if self.starts("/>") {
                    self.i += 2;
                    break true;
                }
                if self.starts(">") {
                    self.i += 1;
                    break false;
                }
                if self.i >= self.s.len() {
                    return self.err("elemento sem fim");
                }
                let key = self.name()?;
                self.skip_ws();
                if !self.starts("=") {
                    return self.err("falta `=` no atributo");
                }
                self.i += 1;
                self.skip_ws();
                let quote = match self.s.get(self.i) {
                    Some(b'"') => "\"",
                    Some(b'\'') => "'",
                    _ => return self.err("valor de atributo sem aspas"),
                };
                self.i += 1;
                let value = self.skip_until(quote)?;
                node.attrs.push((key, unescape(value)));
            };
            let mut done = if closed { Some(node) } else { stack.push(node); None };
            // Conteúdo: texto, filhos e fechamentos, até abrir outro elemento ou acabar a pilha.
            loop {
                if let Some(finished) = done.take() {
                    match stack.last_mut() {
                        Some(parent) => parent.children.push(finished),
                        None => return Ok(finished),
                    }
                }
                let start = self.i;
                while self.i < self.s.len() && self.s[self.i] != b'<' {
                    self.i += 1;
                }
                if self.i > start {
                    let text = std::str::from_utf8(&self.s[start..self.i]).map_err(|e| e.to_string())?;
                    if let Some(top) = stack.last_mut() {
                        top.text.push_str(&unescape(text));
                    }
                }
                if self.i >= self.s.len() {
                    return self.err("fim do arquivo dentro de um elemento");
                }
                if self.starts("<!--") {
                    self.i += 4;
                    self.skip_until("-->")?;
                } else if self.starts("<![CDATA[") {
                    self.i += 9;
                    let text = self.skip_until("]]>")?;
                    if let Some(top) = stack.last_mut() {
                        top.text.push_str(text);
                    }
                } else if self.starts("<?") {
                    self.skip_until("?>")?;
                } else if self.starts("</") {
                    self.i += 2;
                    let name = self.name()?;
                    self.skip_ws();
                    if !self.starts(">") {
                        return self.err("fechamento sem `>`");
                    }
                    self.i += 1;
                    match stack.pop() {
                        Some(top) if top.name == name => done = Some(top),
                        Some(top) => return self.err(&format!("`</{name}>` fecha `<{}>`", top.name)),
                        None => return self.err("fechamento sem abertura"),
                    }
                } else {
                    self.i += 1;
                    break;
                }
            }
        }
    }
}

/// Devolve o elemento raiz.
pub fn parse(text: &str) -> Result<Node, String> {
    let mut r = Reader { s: text.trim_start_matches('\u{feff}').as_bytes(), i: 0 };
    loop {
        r.skip_ws();
        if r.starts("<?") {
            r.skip_until("?>")?;
        } else if r.starts("<!--") {
            r.skip_until("-->")?;
        } else if r.starts("<!") {
            r.skip_until(">")?;
        } else if r.starts("<") {
            r.i += 1;
            return r.element();
        } else {
            return r.err("elemento raiz esperado");
        }
    }
}
