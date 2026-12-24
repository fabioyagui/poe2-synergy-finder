#!/usr/bin/env bash
# Compila o motor para WASM e monta ui/pkg e ui/data. Uso: ui/build.sh [--data-only]
set -euo pipefail
ui="$(cd "$(dirname "$0")" && pwd)"
calc="$(dirname "$ui")"
version="1.0"
bindgen="0.2.130"   # igual ao wasm-bindgen de crates/calc-wasm/Cargo.toml

if [ "${1:-}" != "--data-only" ]; then
  rustup target add wasm32-unknown-unknown >/dev/null
  if ! wasm-bindgen --version 2>/dev/null | grep -q "$bindgen"; then
    cargo install wasm-bindgen-cli --version "$bindgen" --locked
  fi
  # Sem os caminhos deste PC (com o nome do usuário) dentro do .wasm, que é publicado.
  cargo_home="${CARGO_HOME:-$HOME/.cargo}"; root="$calc"
  if command -v cygpath >/dev/null; then cargo_home="$(cygpath -w "$cargo_home")"; root="$(cygpath -w "$calc")"; fi
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="--remap-path-prefix=$cargo_home=cargo --remap-path-prefix=$root=calc"
  (cd "$calc" && cargo build -p calc-wasm --release --target wasm32-unknown-unknown)
  rm -rf "$ui/pkg"
  wasm-bindgen --target web --no-typescript --out-dir "$ui/pkg" \
    "$calc/target/wasm32-unknown-unknown/release/calc_wasm.wasm"
  # wasm-opt (binaryen) encolhe o .wasm em cerca de 40%. Opcional: só roda se já estiver instalado.
  if wasm-opt --version >/dev/null 2>&1; then  # presente e executando (instalado sem a DLL dele, sai com 127)
    wasm-opt -O3 "$ui/pkg/calc_wasm_bg.wasm" -o "$ui/pkg/calc_wasm_bg.opt.wasm"
    mv -f "$ui/pkg/calc_wasm_bg.opt.wasm" "$ui/pkg/calc_wasm_bg.wasm"
  else
    echo "wasm-opt não encontrado ou não executa: o .wasm fica sem essa passada"
  fi
fi

# Dados: cópia de gamedata/<versão> e do relatório do gabarito, com a lista do que existe.
rm -rf "$ui/data"
mkdir -p "$ui/data/$version"
files=""
for f in "$calc/gamedata/$version"/*.json; do
  name="$(basename "$f")"
  cp "$f" "$ui/data/$version/$name"
  files="$files${files:+,}{\"name\":\"$name\",\"bytes\":$(wc -c < "$f" | tr -d ' ')}"
done
report=false
if [ -f "$calc/oracle/report.json" ]; then cp "$calc/oracle/report.json" "$ui/data/report.json"; report=true; fi
# Índices enxutos (busca de gems e árvore desenhada): ui/tools/build_index.py.
python "$ui/tools/build_index.py" "$calc/gamedata/$version" "$ui/data/index"
# Mapa de âncoras do Finder (src/economy.py), para a aba Synergy. Sem o banco do Finder a aba não aparece.
python "$ui/tools/build_synergy.py" "$ui/data/index" || echo "mapa do Synergy não gerado: a aba Synergy não aparece"
# Arte da árvore (texturas do PoB instalado, fora do git). Sem ela a árvore aparece com formas simples.
python "$ui/tools/build_tree_art.py" "$ui/art" || echo "arte da árvore não gerada: a árvore usa as formas simples"
# Molduras, botões, ícones e fontes da interface do jogo (cliente instalado, fora do git). Sem eles o CSS usa cores e fontes de reserva.
python "$ui/tools/build_ui_art.py" "$ui/art" || echo "arte da interface não gerada: a página usa o visual de reserva"
python "$ui/tools/build_gem_art.py" "$calc/gamedata/$version" "$ui/art" || echo "arte das gems não gerada: Skills mostra só a cor do atributo"
# Ícones de debuff do jogo para o módulo Dummy (se ele existir). Sem eles a aba mostra os nomes.
[ ! -f "$ui/modules/dummy/build_icons.py" ] || python "$ui/modules/dummy/build_icons.py" || echo "ícones de debuff não gerados: o Dummy mostra os nomes"
# Aba Farm (se existir): preços guardados pelo Finder, mecânicas e as estratégias do autor. Tudo fora do git; nada vai à rede.
[ ! -f "$ui/modules/craft/build_craft.py" ] || python "$ui/modules/craft/build_craft.py" || echo "mods não gerados: a aba Craft explica como"
[ ! -f "$ui/modules/farm/build_prices.py" ] || python "$ui/modules/farm/build_prices.py" || echo "preços não gerados: a parte Preços explica como"
[ ! -f "$ui/modules/farm/build_strategies.py" ] || python "$ui/modules/farm/build_strategies.py" || echo "mecânicas não geradas: Estratégias fica sem o catálogo"
index=""
for f in "$ui/data/index"/*.json; do [ -f "$f" ] && index="$index${index:+,}\"$(basename "$f" .json)\""; done
printf '{"version":"%s","files":[%s],"report":%s,"index":[%s]}\n' "$version" "$files" "$report" "$index" > "$ui/data/manifest.json"
[ -f "$ui/pkg/calc_wasm_bg.wasm" ] && echo "wasm: $(wc -c < "$ui/pkg/calc_wasm_bg.wasm" | tr -d ' ') bytes"
echo "pronto: python \"$ui/serve.py\""
