//! Texto de uma linha de mod: limpeza e chave do molde. `tools/items/build_itemmap.py` faz o mesmo ao gerar o
//! `itemmap.json` (`antonym`, `template`); os dois lados têm de concordar.

fn antonym_of(word: &str) -> Option<&'static str> {
    match word {
        "increased" => Some("reduced"),
        "reduced" => Some("increased"),
        "more" => Some("less"),
        "less" => Some("more"),
        _ => None,
    }
}

/// `-10% increased X` -> `10% reduced X`, como `itemLib.applyRange` (PoB `Modules/ItemTools.lua`, `antonymFunc`)
/// faz com toda linha antes do ModParser.
pub fn antonym(line: &str) -> String {
    let b = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'-' {
            // -(%d+%.?%d*%%) (%a+)
            let mut j = i + 1;
            let digits = j;
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            if j > digits {
                if j < b.len() && b[j] == b'.' {
                    j += 1;
                }
                while j < b.len() && b[j].is_ascii_digit() {
                    j += 1;
                }
                if j + 1 < b.len() && b[j] == b'%' && b[j + 1] == b' ' {
                    let word_start = j + 2;
                    let mut k = word_start;
                    while k < b.len() && b[k].is_ascii_alphabetic() {
                        k += 1;
                    }
                    if let Some(other) = antonym_of(&line[word_start..k]) {
                        out.push_str(&line[i + 1..word_start]);
                        out.push_str(other);
                        i = k;
                        continue;
                    }
                }
            }
        }
        let ch = line[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Linha em minúsculas com um espaço entre palavras (chave de `ItemMap::lines`).
pub fn exact_key(line: &str) -> String {
    antonym(line).split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// Chave do molde (números trocados por `#`) e os números da linha, na ordem. Sinais ficam no texto.
pub fn template_of(line: &str) -> (String, Vec<f64>) {
    let text = exact_key(line);
    let b = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut args = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let start = i;
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            if i + 1 < b.len() && b[i] == b'.' && b[i + 1].is_ascii_digit() {
                i += 1;
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
            }
            args.push(text[start..i].parse::<f64>().unwrap_or(0.0));
            out.push('#');
        } else {
            let ch = text[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    (out, args)
}

/// Tira `{...}` da linha e devolve o que estava dentro, como pares (chave, valor): `{range:0.5}`, `{rune}`.
pub fn strip_braces(line: &str) -> (String, Vec<(String, String)>) {
    let mut out = String::with_capacity(line.len());
    let mut tags = Vec::new();
    let mut rest = line;
    while let Some(open) = rest.find('{') {
        match rest[open..].find('}') {
            Some(close) => {
                out.push_str(&rest[..open]);
                let inner = &rest[open + 1..open + close];
                let (k, v) = inner.split_once(':').unwrap_or((inner, ""));
                tags.push((k.to_string(), v.to_string()));
                rest = &rest[open + close + 1..];
            }
            None => break,
        }
    }
    out.push_str(rest);
    (out, tags)
}

/// Texto copiado do jogo com detalhes ou do site de trade, no formato comum: `80(70-84)` vira `80` (o valor já é o do
/// item; a faixa é informação) e `[Resistances|Cold Resistance]` vira `Cold Resistance`.
pub fn plain_copy(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(ch) = rest.chars().next() {
        if ch == '(' && out.ends_with(|c: char| c.is_ascii_digit()) {
            if let Some(end) = rest.find(')') {
                let inner = &rest[1..end];
                let numeric = !inner.is_empty() && inner.chars().all(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | '+' | '–'));
                if numeric && inner[1..].contains(['-', '–']) {
                    rest = &rest[end + 1..];
                    continue;
                }
            }
        }
        if ch == '[' {
            if let Some(end) = rest.find(']') {
                let inner = &rest[1..end];
                out.push_str(inner.rsplit('|').next().unwrap_or(inner));
                rest = &rest[end + 1..];
                continue;
            }
        }
        out.push(ch);
        rest = &rest[ch.len_utf8()..];
    }
    out
}

/// Tira os sufixos ` (palavra)` em minúsculas (`(rune)`, `(implicit)`, `(enchant)`...) e devolve as palavras.
pub fn strip_suffix_flags(line: &str) -> (String, Vec<String>) {
    let b = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut flags = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b' ' && i + 1 < b.len() && b[i + 1] == b'(' {
            let mut j = i + 2;
            while j < b.len() && b[j].is_ascii_lowercase() {
                j += 1;
            }
            if j > i + 2 && j < b.len() && b[j] == b')' {
                flags.push(line[i + 2..j].to_string());
                i = j + 1;
                continue;
            }
        }
        let ch = line[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    (out, flags)
}

/// `normaliseModLine` de `Classes/Item.lua`: números -> `#`, `(#-#)` -> `#`, minúsculas.
pub fn normalise(line: &str) -> String {
    let (t, _) = template_of(line);
    t.replace("(-#-#)", "#").replace("(#-#)", "#")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_copy_keeps_the_rolled_value() {
        assert_eq!(plain_copy("+80(70-84) to maximum Life"), "+80 to maximum Life");
        assert_eq!(plain_copy("Adds 9(8-10) to 14.5(12-16) Fire Damage"), "Adds 9 to 14.5 Fire Damage");
        assert_eq!(plain_copy("-20(-25--15)% to [Resistances|Cold Resistance] (implicit)"), "-20% to Cold Resistance (implicit)");
        assert_eq!(plain_copy("+(20-30) to Strength"), "+(20-30) to Strength");
        assert_eq!(plain_copy("Rounds to 5 (rune)"), "Rounds to 5 (rune)");
    }

    #[test]
    fn templates_and_antonyms() {
        assert_eq!(template_of("+21 to  Strength"), ("+# to strength".to_string(), vec![21.0]));
        assert_eq!(template_of("5 to 10 Added Attack Fire Damage per 25 Strength").1, vec![5.0, 10.0, 25.0]);
        assert_eq!(template_of("Critical Hit Chance is 6.50%"), ("critical hit chance is #%".to_string(), vec![6.5]));
        assert_eq!(antonym("-10% increased Attack Speed"), "10% reduced Attack Speed");
        assert_eq!(antonym("-11% to Fire Resistance"), "-11% to Fire Resistance");
        assert_eq!(template_of("-11% to Fire Resistance").0, "-#% to fire resistance");
    }

    #[test]
    fn marks() {
        let (line, tags) = strip_braces("{enchant}{rune}{range:0.5}+12 to Strength");
        assert_eq!(line, "+12 to Strength");
        assert_eq!(tags.len(), 3);
        assert_eq!(tags[2], ("range".to_string(), "0.5".to_string()));
        let (line, flags) = strip_suffix_flags("Bonded: +20 to maximum Life (rune)");
        assert_eq!((line.as_str(), flags), ("Bonded: +20 to maximum Life", vec!["rune".to_string()]));
    }
}
