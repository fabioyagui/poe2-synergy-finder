//! Faixas `(a-b)` das linhas de mod: o valor rolado (`{range:0.4}`), o multiplicador de magnitude (catalisador,
//! "increased modifier magnitudes") e o multiplicador da corrupção (`{corruptedRange:}`).
//! Porta `itemLib.applyRange`, `itemLib.formatValue`, `itemLib.applyValueScalar` e `itemLib.isZeroValueLine` do PoB
//! (`Modules/ItemTools.lua`, licença MIT) e os arredondamentos de `Modules/Common.lua` (`round`, `roundSymmetric`,
//! `floorSymmetric`, `alwaysPositiveRound`). Os padrões de texto do Lua estão escritos à mão, com o padrão original
//! no comentário de cada função. Dados: `ItemMap::scalability` (`data.modScalability`) e `ItemMap::high_precision`.
use crate::text::{exact_key, template_of};
use calc_core::{ItemMap, ModKind};

/// `tostring(número)` do Lua: `%.14g`.
pub fn lua_number(v: f64) -> String {
    if v.is_nan() {
        return "nan".to_string();
    }
    if v.is_infinite() {
        return if v > 0.0 { "inf".to_string() } else { "-inf".to_string() };
    }
    if v == 0.0 {
        return if v.is_sign_negative() { "-0".to_string() } else { "0".to_string() };
    }
    // 14 algarismos significativos; a notação depende do expoente depois de arredondar, como no C.
    let sci = format!("{:.13e}", v);
    let (mantissa, exp) = sci.split_once('e').unwrap();
    let exp: i32 = exp.parse().unwrap();
    let negative = mantissa.starts_with('-');
    let digits: String = mantissa.chars().filter(|c| c.is_ascii_digit()).collect();
    let digits = digits.trim_end_matches('0');
    let digits = if digits.is_empty() { "0" } else { digits };
    let mut out = String::new();
    if negative {
        out.push('-');
    }
    if !(-4..14).contains(&exp) {
        out.push_str(&digits[..1]);
        if digits.len() > 1 {
            out.push('.');
            out.push_str(&digits[1..]);
        }
        out.push_str(&format!("e{}{:02}", if exp < 0 { '-' } else { '+' }, exp.abs()));
    } else if exp < 0 {
        out.push_str("0.");
        out.push_str(&"0".repeat((-exp - 1) as usize));
        out.push_str(digits);
    } else {
        let int_len = exp as usize + 1;
        if digits.len() <= int_len {
            out.push_str(digits);
            out.push_str(&"0".repeat(int_len - digits.len()));
        } else {
            out.push_str(&digits[..int_len]);
            out.push('.');
            out.push_str(&digits[int_len..]);
        }
    }
    out
}

/// `tonumber` de um trecho `%-?%d+%.?%d*` ("5", "-5", "1.5", "10.").
fn number(s: &str) -> f64 {
    s.parse::<f64>().or_else(|_| s.trim_end_matches('.').parse::<f64>()).unwrap_or(0.0)
}

/// `%d+%.?%d*` a partir de `i`: devolve o fim, ou `None` sem dígito em `i`.
fn scan_number(b: &[u8], mut i: usize) -> Option<usize> {
    let start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i == start {
        return None;
    }
    if i < b.len() && b[i] == b'.' {
        i += 1;
    }
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    Some(i)
}

/// `%((%-?%d+%.?%d*)%-(%-?%d+%.?%d*)%)` a partir de `i` (que aponta para o `(`): (mínimo, máximo, fim).
fn scan_range(line: &str, i: usize) -> Option<(f64, f64, usize)> {
    let b = line.as_bytes();
    if b.get(i) != Some(&b'(') {
        return None;
    }
    let min_start = i + 1;
    let mut j = min_start;
    if b.get(j) == Some(&b'-') {
        j += 1;
    }
    let min_end = scan_number(b, j)?;
    if b.get(min_end) != Some(&b'-') {
        return None;
    }
    let max_start = min_end + 1;
    let mut k = max_start;
    if b.get(k) == Some(&b'-') {
        k += 1;
    }
    let max_end = scan_number(b, k)?;
    if b.get(max_end) != Some(&b')') {
        return None;
    }
    Some((number(&line[min_start..min_end]), number(&line[max_start..max_end]), max_end + 1))
}

/// A linha tem uma faixa `%((%-?%d+%.?%d*)%-(%-?%d+%.?%d*)%)` (o teste de `getRangedModList`, `Classes/Item.lua`)?
pub fn has_range(line: &str) -> bool {
    (0..line.len()).any(|i| scan_range(line, i).is_some())
}

/// Troca cada faixa da linha pelo que `f(sinal, mínimo, máximo)` devolve. `signs`: os sinais que o padrão aceita
/// antes do `(` (`[%+-]?` ou `%+?`).
fn replace_ranges(line: &str, signs: &[u8], mut f: impl FnMut(Option<char>, f64, f64) -> String) -> String {
    let b = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < b.len() {
        let signed = signs.contains(&b[i]) && scan_range(line, i + 1).is_some();
        let at = if signed { i + 1 } else { i };
        if let Some((min, max, end)) = scan_range(line, at) {
            out.push_str(&f(if signed { Some(b[i] as char) } else { None }, min, max));
            i = end;
            continue;
        }
        let ch = line[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn antonym_of(word: &str) -> Option<&'static str> {
    match word {
        "increased" => Some("reduced"),
        "reduced" => Some("increased"),
        "more" => Some("less"),
        "less" => Some("more"),
        _ => None,
    }
}

/// `gsub("%-(%d+%.?%d*%%) (%a+)", antonymFunc)`; com `decimals` falso o padrão é `%-(%d+%%) (%a+)` (o do caminho
/// antigo de `applyRange`).
fn antonyms(line: &str, decimals: bool) -> String {
    let b = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'-' {
            let mut j = i + 1;
            let digits = j;
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            if j > digits {
                if decimals {
                    if j < b.len() && b[j] == b'.' {
                        j += 1;
                    }
                    while j < b.len() && b[j].is_ascii_digit() {
                        j += 1;
                    }
                }
                if j + 1 < b.len() && b[j] == b'%' && b[j + 1] == b' ' {
                    let word_start = j + 2;
                    let mut k = word_start;
                    while k < b.len() && b[k].is_ascii_alphabetic() {
                        k += 1;
                    }
                    if k > word_start {
                        match antonym_of(&line[word_start..k]) {
                            Some(other) => {
                                out.push_str(&line[i + 1..word_start]);
                                out.push_str(other);
                            }
                            None => out.push_str(&line[i..k]),
                        }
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

fn round_symmetric(v: f64) -> f64 {
    if v >= 0.0 { (v + 0.5).floor() } else { (v - 0.5).ceil() }
}

fn round_symmetric_dec(v: f64, dec: i32) -> f64 {
    let factor = 10f64.powi(dec);
    if v >= 0.0 { (v * factor + 0.5).floor() / factor } else { (v * factor - 0.5).ceil() / factor }
}

/// O que os formatos de uma entrada de `data.modScalability` dizem (a cadeia de `elseif format ==` de `applyRange`):
/// (precision, displayPrecision, ifRequired). Cada formato da lista sobrescreve o anterior.
fn format_precision(formats: &[&str]) -> (Option<f64>, Option<i32>, bool) {
    let (mut precision, mut display, mut if_required) = (None, None, false);
    for format in formats {
        let (p, d, r): (f64, Option<i32>, bool) = match *format {
            "divide_by_two_0dp" => (2.0, Some(0), true),
            "divide_by_three" => (3.0, None, false),
            "divide_by_four" => (4.0, None, false),
            "divide_by_five" => (5.0, None, false),
            "divide_by_six" => (6.0, None, false),
            "divide_by_ten_0dp" => (10.0, Some(0), false),
            "divide_by_ten_1dp" => (10.0, Some(1), false),
            "divide_by_ten_1dp_if_required" => (10.0, Some(1), true),
            "divide_by_twelve" => (12.0, None, false),
            "divide_by_fifteen_0dp" => (15.0, Some(0), false),
            "divide_by_twenty" => (20.0, None, false),
            "divide_by_twenty_then_double_0dp" => (10.0, Some(0), false),
            "divide_by_one_hundred" | "divide_by_one_hundred_and_negate" => (100.0, None, false),
            "divide_by_one_hundred_0dp" => (100.0, Some(0), false),
            "divide_by_one_hundred_1dp" => (100.0, Some(1), false),
            "divide_by_one_hundred_2dp" => (100.0, Some(2), false),
            "divide_by_one_hundred_2dp_if_required" => (100.0, Some(2), true),
            "divide_by_one_thousand" => (1000.0, None, false),
            "divide_by_ten_thousand_1dp" => (10000.0, Some(1), false),
            "per_minute_to_per_second" => (60.0, None, false),
            "per_minute_to_per_second_0dp" => (60.0, Some(0), false),
            "per_minute_to_per_second_1dp" => (60.0, Some(1), false),
            "per_minute_to_per_second_2dp" => (60.0, Some(2), false),
            "per_minute_to_per_second_2dp_if_required" => (60.0, Some(2), true),
            "milliseconds_to_seconds" | "milliseconds_to_seconds_halved" => (1000.0, None, false),
            "milliseconds_to_seconds_0dp" => (1000.0, Some(0), false),
            "milliseconds_to_seconds_1dp" => (1000.0, Some(1), false),
            "milliseconds_to_seconds_2dp" => (1000.0, Some(2), false),
            "locations_to_metres" => (10.0, Some(1), false),
            "milliseconds_to_seconds_2dp_if_required" => (1000.0, Some(2), true),
            "deciseconds_to_seconds" => (10.0, None, false),
            _ => continue,
        };
        // No Lua cada ramo só escreve as variáveis que cita: as outras ficam com o valor do formato anterior.
        precision = Some(p);
        if d.is_some() {
            display = d;
        }
        if r {
            if_required = true;
        }
    }
    (precision, display, if_required)
}

/// `itemLib.formatValue`.
fn format_value(value: &str, base_scalar: f64, value_scalar: f64, precision: f64, display: Option<i32>, if_required: bool) -> String {
    let mut v = round_symmetric(number(value) * precision);
    if base_scalar != 1.0 {
        v = (v * base_scalar + 0.5).trunc(); // alwaysPositiveRound
    }
    if value_scalar != 1.0 {
        v = (v * value_scalar).trunc(); // floorSymmetric
    }
    v /= precision;
    if let Some(dec) = display {
        v = round_symmetric_dec(v, dec);
        if !if_required {
            return format!("{:.*}", dec as usize, v);
        }
        return lua_number(v);
    }
    let dec = ((precision.log10() + 0.001).floor() as i32).min(2);
    lua_number(round_symmetric_dec(v, dec))
}

/// Troca a n-ésima `#` (base 1) de `line` por `with`.
fn replace_nth_hash(line: &str, with: &str, n: usize) -> String {
    let mut count = 0;
    let mut out = String::with_capacity(line.len() + with.len());
    for ch in line.chars() {
        if ch == '#' {
            count += 1;
            if count == n {
                out.push_str(with);
                continue;
            }
        }
        out.push(ch);
    }
    out
}

fn scal_key(line: &str) -> String {
    line.replace("+#", "#")
}

/// `checkSubstitutionCombinations`: devolve os números de volta à linha, das combinações maiores para as menores,
/// até achar uma chave de `data.modScalability`.
fn check_combinations(map: &ItemMap, start: usize, count: usize, indices: &mut Vec<usize>, line: &str, values: &[String]) -> Option<(String, Vec<String>)> {
    if indices.len() == count {
        let mut modified = line.to_string();
        for (substituted, idx) in indices.iter().enumerate() {
            modified = replace_nth_hash(&modified, &values[*idx], idx + 1 - substituted);
        }
        if map.scalability.contains_key(&scal_key(&modified)) {
            let remaining = values.iter().enumerate().filter(|(i, _)| !indices.contains(i)).map(|(_, v)| v.clone()).collect();
            return Some((modified, remaining));
        }
        return None;
    }
    for j in start..values.len() {
        indices.push(j);
        if let Some(found) = check_combinations(map, j + 1, count, indices, line, values) {
            return Some(found);
        }
        indices.pop();
    }
    None
}

fn find_scalable_line(map: &ItemMap, line: &str, values: &[String]) -> Option<(String, Vec<String>)> {
    for count in (1..=values.len()).rev() {
        let mut indices = Vec::new();
        if let Some(found) = check_combinations(map, 0, count, &mut indices, line, values) {
            return Some(found);
        }
    }
    if map.scalability.contains_key(&scal_key(line)) {
        return Some((line.to_string(), values.to_vec()));
    }
    None
}

/// Casas decimais de `data.highPrecisionMods` para a linha, pelo que o `itemmap.json` diz dela (no PoB é o que o
/// ModParser devolve). Linha fora do itemmap: sem precisão (ela não vira modificador de qualquer jeito).
fn high_precision(map: &ItemMap, line: &str) -> Option<u32> {
    let entries = map.lines.get(&exact_key(line)).or_else(|| map.templates.get(&template_of(line).0))?;
    let mut found = None;
    for e in entries {
        let kind = match e.kind {
            ModKind::Base => "BASE",
            ModKind::Inc => "INC",
            ModKind::More => "MORE",
            ModKind::Override => "OVERRIDE",
            ModKind::Flag => "FLAG",
        };
        if let Some(p) = map.high_precision.get(&format!("{}:{kind}", e.stat.name())) {
            found = Some(*p);
        }
    }
    found
}

/// `itemLib.applyValueScalar`: escala os primeiros `numbers` números da linha.
fn apply_value_scalar(line: &str, value_scalar: f64, base_scalar: Option<f64>, numbers: usize, precision: Option<u32>) -> String {
    if value_scalar == 1.0 && !base_scalar.is_some_and(|b| b != 1.0) {
        return line.to_string();
    }
    let b = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    let mut done = 0;
    while i < b.len() {
        if done < numbers && b[i].is_ascii_digit() {
            match precision {
                Some(precision) => {
                    // gsub("(%d+%.?%d*)", ...)
                    let end = scan_number(b, i).unwrap();
                    let power = 10f64.powi(precision as i32);
                    let mut v = number(&line[i..end]);
                    if let Some(base) = base_scalar {
                        v = (v * base * power + 0.5).floor() / power;
                    }
                    v = (v * value_scalar * power).floor() / power;
                    out.push_str(&lua_number(v));
                    i = end;
                    done += 1;
                    continue;
                }
                None => {
                    // gsub("(%d+)([^%.])", ...): os dígitos e um caractere que não é ponto (o Lua volta um dígito
                    // quando o seguinte é ponto ou o fim da linha).
                    let mut run = i;
                    while run < b.len() && b[run].is_ascii_digit() {
                        run += 1;
                    }
                    let end = if run < b.len() && b[run] != b'.' { Some(run) } else if run - i >= 2 { Some(run - 1) } else { None };
                    if let Some(end) = end {
                        let mut v = number(&line[i..end]);
                        if let Some(base) = base_scalar {
                            v = (v * base + 0.5).floor();
                        }
                        v = (v * value_scalar + 0.001).floor();
                        out.push_str(&lua_number(v));
                        let suffix = line[end..].chars().next().unwrap();
                        out.push(suffix);
                        i = end + suffix.len_utf8();
                        done += 1;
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

/// `itemLib.applyRange(line, range, valueScalar, baseValueScalar)`: a linha com cada faixa `(a-b)` no ponto `range`
/// (0 a 1) e os números que escalam multiplicados. `value_scalar` 1 = sem multiplicador (o `nil` do PoB).
pub fn apply_range(map: &ItemMap, line: &str, range: f64, value_scalar: f64, base_scalar: Option<f64>) -> String {
    // gsub("([%+-]?)%((%-?%d+%.?%d*)%-(%-?%d+%.?%d*)%)", ...) :gsub(antônimos) :gsub("(%-?%d+%.?%d*)", "#")
    let ranged = replace_ranges(line, b"+-", |sign, min, max| {
        let mut value = min + range * (max - min);
        if sign == Some('-') {
            value = -value;
        }
        if sign == Some('+') && value > 0.0 { format!("+{}", lua_number(value)) } else { lua_number(value) }
    });
    let ranged = antonyms(&ranged, true);
    let b = ranged.as_bytes();
    let mut stripped = String::with_capacity(ranged.len());
    let mut values: Vec<String> = Vec::new();
    let mut i = 0;
    while i < b.len() {
        let digits = if b[i] == b'-' { i + 1 } else { i };
        if let Some(end) = scan_number(b, digits) {
            values.push(ranged[i..end].to_string());
            stripped.push('#');
            i = end;
            continue;
        }
        let ch = ranged[i..].chars().next().unwrap();
        stripped.push(ch);
        i += ch.len_utf8();
    }

    if let Some((mut scalable_line, mut scalable_values)) = find_scalable_line(map, &stripped, &values) {
        let entries = &map.scalability[&scal_key(&scalable_line)];
        for (i, entry) in entries.iter().enumerate() {
            if i >= scalable_values.len() {
                break;
            }
            let mut parts = entry.split('|');
            let is_scalable = parts.next() == Some("1");
            let formats: Vec<&str> = parts.collect();
            let (precision, display, if_required) = format_precision(&formats);
            let scaled = is_scalable && (base_scalar.is_some_and(|b| b != 1.0) || value_scalar != 1.0);
            let (base, value) = if scaled { (base_scalar.unwrap_or(1.0), value_scalar) } else { (1.0, 1.0) };
            scalable_values[i] = format_value(&scalable_values[i], base, value, precision.unwrap_or(1.0), display, if_required);
        }
        for replacement in &scalable_values {
            scalable_line = scalable_line.replacen('#', replacement, 1);
        }
        return scalable_line;
    }

    // Caminho antigo ("fallback to old method for determining scalability").
    let mut precision_same = true;
    let test_line = if !line.contains('-') {
        line.to_string()
    } else {
        let replaced = replace_ranges(line, b"+", |plus, min, max| {
            let exact = min + range * (max - min);
            let rounded = (exact + 0.5).floor();
            if rounded != exact {
                precision_same = false;
            }
            format!("{}{}", if rounded < 0.0 { "" } else if plus.is_some() { "+" } else { "" }, lua_number(rounded))
        });
        antonyms(&replaced, false)
    };
    if precision_same && value_scalar == 1.0 && !base_scalar.is_some_and(|b| b != 1.0) {
        return test_line;
    }
    let mut precision = high_precision(map, &test_line);
    if precision.is_none() {
        // line:match("(%d+%.%d*)")
        let lb = line.as_bytes();
        if (1..lb.len()).any(|i| lb[i] == b'.' && lb[i - 1].is_ascii_digit()) {
            precision = Some(map.default_high_precision.unwrap_or(1));
        }
    }
    let mut numbers = 0;
    let power = 10f64.powi(precision.unwrap_or(0) as i32);
    let replaced = replace_ranges(line, b"+", |plus, min, max| {
        numbers += 1;
        let value = ((min + range * (max - min)) * power + 0.5).floor() / power;
        format!("{}{}", if value < 0.0 { "" } else if plus.is_some() { "+" } else { "" }, lua_number(value))
    });
    let replaced = antonyms(&replaced, false);
    if numbers == 0 {
        // line:match("(%d+%.?%d*)%%? "): um número seguido de espaço (com ou sem %)
        let rb = replaced.as_bytes();
        let mut i = 0;
        while i < rb.len() {
            if let Some(end) = scan_number(rb, i) {
                // O Lua tenta de novo com menos caracteres: "5." seguido de espaço casa pelo ponto opcional.
                let after = if rb.get(end) == Some(&b'%') { end + 1 } else { end };
                if rb.get(after) == Some(&b' ') {
                    numbers = 1;
                    break;
                }
                i = end;
            } else {
                i += 1;
            }
        }
    }
    apply_value_scalar(&replaced, value_scalar, base_scalar, numbers, precision)
}

/// `itemLib.isZeroValueLine`: linha cujo valor rolado é zero (o PoB não lhe dá modificador nenhum).
pub fn is_zero_value_line(line: &str) -> bool {
    let b = line.as_bytes();
    // "^%+?0%%? " e " %+?0%%? ": "0" (com + e % opcionais) no começo da linha ou depois de um espaço, e um espaço.
    let zero_at = |mut i: usize| -> bool {
        if b.get(i) == Some(&b'+') {
            i += 1;
        }
        if b.get(i) != Some(&b'0') {
            return false;
        }
        i += 1;
        if b.get(i) == Some(&b'%') {
            i += 1;
        }
        b.get(i) == Some(&b' ')
    };
    if zero_at(0) {
        return true;
    }
    let inner = (0..b.len()).any(|i| b[i] == b' ' && zero_at(i + 1));
    if inner {
        // not line:match("0 to [1-9]") and not line:match("0%% to %d+%%")
        let zero_to_digit = line.match_indices("0 to ").any(|(i, _)| b.get(i + 5).is_some_and(|c| (b'1'..=b'9').contains(c)));
        let zero_pct_to = line.match_indices("0% to ").any(|(i, _)| {
            let mut j = i + 6;
            let start = j;
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            j > start && b.get(j) == Some(&b'%')
        });
        if !zero_to_digit && !zero_pct_to {
            return true;
        }
    }
    line.contains(" 0-0 ") || line.contains(" 0 to 0 ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lua_numbers() {
        assert_eq!(lua_number(86.0), "86");
        assert_eq!(lua_number(-15.0), "-15");
        assert_eq!(lua_number(6.7800003), "6.7800003");
        assert_eq!(lua_number(0.1 + 0.2), "0.3");
        assert_eq!(lua_number(1e15), "1e+15");
        assert_eq!(lua_number(0.00001), "1e-05");
        assert_eq!(lua_number(123456789012345.0), "1.2345678901234e+14");
        assert_eq!(lua_number(2.5), "2.5");
    }

    #[test]
    fn zero_lines() {
        assert!(is_zero_value_line("+0 to maximum Life"));
        assert!(is_zero_value_line("Adds 0 to 0 Fire Damage"));
        assert!(!is_zero_value_line("Adds 0 to 5 Fire Damage"));
        assert!(!is_zero_value_line("+10 to maximum Life"));
    }
}
