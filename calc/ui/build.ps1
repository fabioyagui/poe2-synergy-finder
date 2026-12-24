# Compila o motor para WASM e monta ui/pkg e ui/data. Uso: ui\build.ps1 [-DataOnly]
param([switch]$DataOnly)
$ErrorActionPreference = 'Stop'
$ui = $PSScriptRoot
$calc = Split-Path $ui -Parent
$version = '1.0'
$bindgen = '0.2.130'   # igual ao wasm-bindgen de crates/calc-wasm/Cargo.toml

if (-not $DataOnly) {
    rustup target add wasm32-unknown-unknown | Out-Null
    $have = ''
    if (Get-Command wasm-bindgen -ErrorAction SilentlyContinue) { $have = (wasm-bindgen --version) }
    if ($have -notmatch [regex]::Escape($bindgen)) {
        cargo install wasm-bindgen-cli --version $bindgen --locked
        if ($LASTEXITCODE -ne 0) { throw 'cargo install wasm-bindgen-cli falhou' }
    }
    Push-Location $calc
    # Sem os caminhos deste PC (com o nome do usuário) dentro do .wasm, que é publicado.
    $cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { "$HOME\.cargo" }
    $env:CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS = "--remap-path-prefix=$cargoHome=cargo --remap-path-prefix=$calc=calc"
    try {
        cargo build -p calc-wasm --release --target wasm32-unknown-unknown
        if ($LASTEXITCODE -ne 0) { throw 'cargo build falhou' }
    } finally { Pop-Location }
    if (Test-Path "$ui\pkg") { Remove-Item -Recurse -Force "$ui\pkg" }
    wasm-bindgen --target web --no-typescript --out-dir "$ui\pkg" "$calc\target\wasm32-unknown-unknown\release\calc_wasm.wasm"
    if ($LASTEXITCODE -ne 0) { throw 'wasm-bindgen falhou' }
    # wasm-opt (binaryen) encolhe o .wasm em cerca de 40%. Opcional: só roda se já estiver instalado
    # (`cargo install wasm-opt --locked`); sem ele o pacote funciona igual, só fica maior.
    if (Get-Command wasm-opt -ErrorAction SilentlyContinue) {
        $raw = (Get-Item "$ui\pkg\calc_wasm_bg.wasm").Length
        wasm-opt -O3 "$ui\pkg\calc_wasm_bg.wasm" -o "$ui\pkg\calc_wasm_bg.opt.wasm"
        if ($LASTEXITCODE -ne 0) { throw 'wasm-opt falhou' }
        Move-Item -Force "$ui\pkg\calc_wasm_bg.opt.wasm" "$ui\pkg\calc_wasm_bg.wasm"
        "wasm-opt -O3: $raw -> $((Get-Item "$ui\pkg\calc_wasm_bg.wasm").Length) bytes"
    } else { 'wasm-opt não encontrado: o .wasm fica sem essa passada' }
}

# Dados: cópia de gamedata/<versão> e do relatório do gabarito, com a lista do que existe.
if (Test-Path "$ui\data") { Remove-Item -Recurse -Force "$ui\data" }
New-Item -ItemType Directory -Force "$ui\data\$version" | Out-Null
$files = @()
foreach ($f in Get-ChildItem "$calc\gamedata\$version\*.json") {
    Copy-Item $f.FullName "$ui\data\$version\$($f.Name)"
    $files += '{"name":"' + $f.Name + '","bytes":' + $f.Length + '}'
}
$report = 'false'
if (Test-Path "$calc\oracle\report.json") { Copy-Item "$calc\oracle\report.json" "$ui\data\report.json"; $report = 'true' }
# Índices enxutos (busca de gems e árvore desenhada): ui/tools/build_index.py.
python "$ui\tools\build_index.py" "$calc\gamedata\$version" "$ui\data\index"
if ($LASTEXITCODE -ne 0) { throw 'build_index.py falhou' }
# Mapa de âncoras do Finder (src/economy.py), para a aba Synergy. Sem o banco do Finder a aba não aparece.
python "$ui\tools\build_synergy.py" "$ui\data\index"
if ($LASTEXITCODE -ne 0) { Write-Warning 'mapa do Synergy não gerado: a aba Synergy não aparece' }
# Arte da árvore (texturas do PoB instalado, fora do git). Sem ela a árvore aparece com formas simples.
# Molduras, botões, ícones e fontes da interface do jogo (cliente instalado, fora do git); sem eles vale o visual de reserva.
python "$ui\tools\build_ui_art.py" "$ui\art"
if ($LASTEXITCODE -ne 0) { Write-Warning 'arte da interface não gerada: a página usa o visual de reserva' }
python "$ui\tools\build_gem_art.py" "$calc\gamedata\$version" "$ui\art"
if ($LASTEXITCODE -ne 0) { Write-Warning 'arte das gems não gerada: Skills mostra só a cor do atributo' }
python "$ui\tools\build_tree_art.py" "$ui\art"
if ($LASTEXITCODE -ne 0) { Write-Host 'arte da árvore não gerada: a árvore usa as formas simples' }
if (Test-Path "$ui\modules\dummy\build_icons.py") {
    python "$ui\modules\dummy\build_icons.py"
    if ($LASTEXITCODE -ne 0) { Write-Host 'ícones de debuff não gerados: o Dummy mostra os nomes' }
}
if (Test-Path "$ui\modules\craft\build_craft.py") {
    python "$ui\modules\craft\build_craft.py"
    if ($LASTEXITCODE -ne 0) { Write-Host 'mods nao gerados: a aba Craft explica como' }
}
# Aba Farm (se existir): precos guardados pelo Finder, mecanicas e as estrategias do autor. Nada vai a rede.
foreach ($part in 'build_prices.py', 'build_strategies.py') {
    $script = "$ui\modules\farm\$part"
    if (Test-Path $script) {
        python $script
        if ($LASTEXITCODE -ne 0) { Write-Host "aba Farm: $part falhou, essa parte fica sem os dados" }
    }
}
$index = @(Get-ChildItem "$ui\data\index\*.json" | ForEach-Object { '"' + $_.BaseName + '"' })
$manifest = '{"version":"' + $version + '","files":[' + ($files -join ',') + '],"report":' + $report + ',"index":[' + ($index -join ',') + ']}'
[IO.File]::WriteAllText("$ui\data\manifest.json", $manifest)   # sem BOM
if (Test-Path "$ui\pkg\calc_wasm_bg.wasm") { "wasm: $((Get-Item "$ui\pkg\calc_wasm_bg.wasm").Length) bytes" }
"pronto: python `"$ui\serve.py`""
