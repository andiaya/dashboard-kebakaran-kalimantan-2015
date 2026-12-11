<#
  push_github.ps1 - mengunggah folder Dashboard ke GitHub dengan aman.

  Pemakaian pertama (jalankan di folder Dashboard):
      powershell -ExecutionPolicy Bypass -File .\push_github.ps1 -RepoUrl https://github.com/NAMA/REPO.git
  Pembaruan berikutnya:
      powershell -ExecutionPolicy Bypass -File .\push_github.ps1

  Yang diperiksa sebelum push:
    1. Git terpasang dan skrip dijalankan di folder Dashboard.
    2. data/ ada dan data/meta.json adalah JSON yang valid (tanpa NaN).
    3. .gitignore mengecualikan drive_config.json, *.zip, .env, dan folder cache.
    4. Tidak ada berkas > 95 MB (batas GitHub 100 MB).
    5. Tidak ada kunci API, token, atau kunci privat di berkas yang akan diunggah.
    6. Daftar perubahan ditampilkan dan push hanya berjalan setelah dijawab "y".
  Skrip tidak pernah memakai --force dan tidak menyimpan kata sandi atau token.
  Login GitHub ditangani Git Credential Manager (jendela browser) bawaan Git for Windows.
#>
param(
    [string]$RepoUrl = "",
    [string]$Pesan = ""
)
$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $PSScriptRoot

function Berhenti([string]$m) { Write-Host "`nBERHENTI: $m" -ForegroundColor Red; exit 1 }
function Info([string]$m) { Write-Host $m -ForegroundColor Cyan }
function Ok([string]$m) { Write-Host "  ok  $m" -ForegroundColor Green }

# ---------------------------------------------------------------- 1. lingkungan
Info "1. Memeriksa Git dan folder"
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Berhenti "Git belum terpasang. Pasang dari https://git-scm.com/download/win lalu buka ulang terminal."
}
if (-not (Test-Path "index.html") -or -not (Test-Path "geoportal.html") -or -not (Test-Path "assets")) {
    Berhenti "Jalankan skrip ini dari folder Dashboard (yang berisi index.html dan geoportal.html)."
}
Ok "Git $((git --version) -replace 'git version ', '') dan folder Dashboard"

# ---------------------------------------------------------------- 2. data
Info "2. Memeriksa folder data/"
if (-not (Test-Path "data/meta.json")) {
    Berhenti "data/meta.json tidak ada. Jalankan dulu: python unduh_data.py --url ""LINK"" atau --dari ""PATH_ZIP""."
}
foreach ($f in Get-ChildItem -Path "data" -Filter "*.json") {
    $teks = [IO.File]::ReadAllText($f.FullName)
    if ($teks -match '\bNaN\b|\bInfinity\b') { Berhenti "data/$($f.Name) berisi NaN atau Infinity (bukan JSON baku). Jalankan ulang siapkan_data_dashboard terbaru." }
}
try { [IO.File]::ReadAllText((Resolve-Path "data/meta.json")) | ConvertFrom-Json | Out-Null }
catch { Berhenti "data/meta.json bukan JSON yang valid." }
$nPanel = (Get-ChildItem -Path "data/panel" -File -ErrorAction SilentlyContinue | Measure-Object).Count
Ok "data/ valid ($nPanel panel citra validasi)"

# ---------------------------------------------------------------- 3. .gitignore
Info "3. Memastikan .gitignore"
$wajib = @("drive_config.json", "*.zip", ".env", "*.env", "__pycache__/", ".ipynb_checkpoints/", "*.pem", "credentials*.json", "service_account*.json")
if (-not (Test-Path ".gitignore")) { New-Item -ItemType File -Path ".gitignore" | Out-Null }
$isi = @(Get-Content ".gitignore" -ErrorAction SilentlyContinue)
foreach ($w in $wajib) { if ($isi -notcontains $w) { Add-Content -Path ".gitignore" -Value $w; Write-Host "  + $w" } }
Ok ".gitignore lengkap"

# ---------------------------------------------------------------- 4. repositori lokal
Info "4. Menyiapkan repositori lokal"
if (-not (Test-Path ".git")) {
    git init | Out-Null
    git symbolic-ref HEAD refs/heads/main
    Ok "repositori git baru dibuat (branch main)"
}
$cabang = (git rev-parse --abbrev-ref HEAD 2>$null)
if (-not $cabang -or $cabang -eq "HEAD") { $cabang = "main" }
if (-not (git config user.name)) { git config user.name (Read-Host "  Nama untuk commit (mis. Kelompok 4)") }
if (-not (git config user.email)) { git config user.email (Read-Host "  Email akun GitHub") }
git add -A
if ($LASTEXITCODE -ne 0) { Berhenti "git add gagal." }

# ---------------------------------------------------------------- 5. pemeriksaan keamanan
Info "5. Memeriksa ukuran berkas dan rahasia"
$berkas = @(git ls-files)
$terlarang = $berkas | Where-Object { $_ -match '(^|/)(drive_config\.json|\.env|credentials[^/]*\.json|service_account[^/]*\.json)$|\.pem$|\.zip$' }
if ($terlarang) { git reset -q; Berhenti "Berkas berikut tidak boleh diunggah: $($terlarang -join ', ')" }

$besar = @(); $total = 0
foreach ($f in $berkas) {
    if (Test-Path -LiteralPath $f) {
        $n = (Get-Item -LiteralPath $f).Length; $total += $n
        if ($n -gt 95MB) { $besar += "$f ($([math]::Round($n / 1MB)) MB)" }
    }
}
if ($besar) { git reset -q; Berhenti "Berkas melebihi 95 MB: $($besar -join ', ')" }
Ok "$($berkas.Count) berkas, total $([math]::Round($total / 1MB, 1)) MB, tidak ada yang > 95 MB"

$pola = @(
    @{n = "Google API key"; p = 'AIza[0-9A-Za-z_\-]{35}'},
    @{n = "Anthropic API key"; p = 'sk-ant-[0-9A-Za-z_\-]{20,}'},
    @{n = "OpenAI API key"; p = '\bsk-(proj-)?[0-9A-Za-z]{32,}'},
    @{n = "GitHub token"; p = 'gh[pousr]_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{30,}'},
    @{n = "AWS access key"; p = '\bAKIA[0-9A-Z]{16}\b'},
    @{n = "kunci privat"; p = '-----BEGIN [A-Z ]*PRIVATE KEY-----'},
    @{n = "service account Google"; p = '"type"\s*:\s*"service_account"'},
    @{n = "FIRMS MAP_KEY"; p = 'FIRMS_MAP_KEY\s*=\s*"[0-9a-f]{20,}"'}
)
$teksExt = @(".py", ".js", ".html", ".css", ".md", ".json", ".geojson", ".ipynb", ".txt", ".csv", ".ps1", ".yml", ".yaml")
$temuan = @()
foreach ($f in $berkas) {
    if ($f -like "assets/vendor/*") { continue }
    if ($teksExt -notcontains [IO.Path]::GetExtension($f).ToLower()) { continue }
    if (-not (Test-Path -LiteralPath $f)) { continue }
    $teks = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $f))
    foreach ($q in $pola) { if ($teks -match $q.p) { $temuan += "$f : $($q.n)" } }
}
if ($temuan) { git reset -q; Berhenti "Kemungkinan rahasia ditemukan, tidak ada yang diunggah:`n  $($temuan -join "`n  ")" }
Ok "tidak ada kunci API, token, atau kunci privat"

# ---------------------------------------------------------------- 6. konfirmasi
Info "6. Perubahan yang akan diunggah"
$status = @(git status --short)
if ($status.Count -eq 0) { Write-Host "  Tidak ada perubahan baru sejak commit terakhir." }
else {
    $status | Select-Object -First 30 | ForEach-Object { Write-Host "  $_" }
    if ($status.Count -gt 30) { Write-Host "  ... dan $($status.Count - 30) berkas lain" }
}
$jawab = Read-Host "`nLanjutkan commit dan push ke GitHub? (y/n)"
if ($jawab -ne "y") { git reset -q; Write-Host "Dibatalkan. Tidak ada yang diunggah."; exit 0 }

if ($status.Count -gt 0) {
    if (-not $Pesan) { $Pesan = "Perbarui dashboard " + (Get-Date -Format "yyyy-MM-dd HH:mm") }
    git commit -q -m $Pesan
    if ($LASTEXITCODE -ne 0) { Berhenti "git commit gagal." }
    Ok "commit: $Pesan"
}

# ---------------------------------------------------------------- 7. remote dan push (tanpa --force)
Info "7. Push ke GitHub"
$remote = @(git remote)
if ($remote -notcontains "origin") {
    if (-not $RepoUrl) { $RepoUrl = Read-Host "  URL repositori GitHub (https://github.com/NAMA/REPO.git)" }
    if ($RepoUrl -notmatch '^https://github\.com/[^/]+/[^/]+?(\.git)?/?$') { Berhenti "URL tidak dikenali: $RepoUrl" }
    git remote add origin $RepoUrl
} elseif ($RepoUrl -and ((git remote get-url origin) -ne $RepoUrl)) {
    Berhenti "origin sudah menunjuk ke $(git remote get-url origin). Hapus -RepoUrl atau ubah dengan: git remote set-url origin URL"
}
$url = git remote get-url origin

$adaDiRemote = git ls-remote --heads origin $cabang 2>$null
if ($LASTEXITCODE -ne 0) { Berhenti "Tidak dapat menghubungi $url. Periksa URL, koneksi, dan akses akun GitHub." }
if ($adaDiRemote) {
    git pull --rebase -q origin $cabang
    if ($LASTEXITCODE -ne 0) {
        git rebase --abort 2>$null
        Berhenti ("Riwayat di GitHub berbeda dengan folder ini (mis. repositori dibuat dengan README). " +
                  "Buat repositori baru yang kosong (tanpa README, .gitignore, atau license), atau selesaikan konflik secara manual.")
    }
}
git push -u origin $cabang
if ($LASTEXITCODE -ne 0) { Berhenti "Push gagal. Pastikan Anda login ke akun yang memiliki akses tulis ke $url." }

# ---------------------------------------------------------------- 8. alamat GitHub Pages
if ($url -match 'github\.com[/:]([^/]+)/([^/]+?)(\.git)?/?$') {
    $pemilik = $Matches[1]; $repo = $Matches[2]
    Write-Host ""
    Ok "Selesai. Kode ada di https://github.com/$pemilik/$repo"
    Write-Host "  Aktifkan sekali: Settings > Pages > Deploy from a branch > $cabang / (root) > Save"
    Write-Host "  Alamat situs (1-2 menit setelah aktif): https://$($pemilik.ToLower()).github.io/$repo/" -ForegroundColor Yellow
}
