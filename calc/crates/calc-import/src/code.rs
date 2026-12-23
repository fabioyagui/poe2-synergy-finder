//! Código de importação do PoB: o XML comprimido com zlib e escrito em base64 "url-safe" (`-` e `_` no lugar de
//! `+` e `/`), como `Modules/Common.lua` (`common.base64.encode` + `Deflate`) e `ImportTab` fazem.

fn sextet(c: u8) -> Option<u32> {
    Some(match c {
        b'A'..=b'Z' => c - b'A',
        b'a'..=b'z' => c - b'a' + 26,
        b'0'..=b'9' => c - b'0' + 52,
        b'+' | b'-' => 62,
        b'/' | b'_' => 63,
        _ => return None,
    } as u32)
}

/// Base64 comum ou url-safe; espaços, quebras de linha e `=` são ignorados.
pub fn base64_decode(text: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for (i, c) in text.bytes().enumerate() {
        if c.is_ascii_whitespace() || c == b'=' {
            continue;
        }
        let v = sextet(c).ok_or_else(|| format!("código de importação: caractere inválido na posição {i}"))?;
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Ok(out)
}

/// O XML dentro de um código de importação do PoB.
pub fn xml_from_code(code: &str) -> Result<String, String> {
    let bytes = base64_decode(code.trim())?;
    if bytes.is_empty() {
        return Err("código de importação vazio".to_string());
    }
    let raw = miniz_oxide::inflate::decompress_to_vec_zlib_with_limit(&bytes, 64 << 20)
        .map_err(|e| format!("código de importação: zlib falhou ({:?})", e.status))?;
    String::from_utf8(raw).map_err(|e| format!("código de importação: o conteúdo não é UTF-8 ({e})"))
}

/// Base64 url-safe (`-` e `_`), com o `=` de preenchimento, como o PoB escreve o código de importação.
pub fn base64_encode(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (chunk[0] as u32) << 16 | (*chunk.get(1).unwrap_or(&0) as u32) << 8 | *chunk.get(2).unwrap_or(&0) as u32;
        out.push(ALPHABET[(n >> 18) as usize & 63] as char);
        out.push(ALPHABET[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { ALPHABET[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { ALPHABET[n as usize & 63] as char } else { '=' });
    }
    out
}

/// O código de importação de um XML: zlib + base64 url-safe (o que o PoB aceita em Import/Export Build).
pub fn code_from_xml(xml: &str) -> String {
    base64_encode(&miniz_oxide::deflate::compress_to_vec_zlib(xml.as_bytes(), 9))
}
