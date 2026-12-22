# Simpan kunci API Groq ke Secret groq-secret di cluster, tanpa docker/.env.
# Kunci diketik tersembunyi, tidak tersimpan di file, riwayat shell, atau manifest.
# Pakai (dari root repo, PowerShell):  .\k8s\set-groq-key.ps1
$ErrorActionPreference = 'Stop'
$secure = Read-Host -AsSecureString 'Tempel GROQ API key (gsk_...)'
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim()
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if (-not $key) { throw 'Kunci kosong, dibatalkan.' }

kubectl create namespace changxue --dry-run=client -o yaml | kubectl apply -f - | Out-Null
# Lewat stdin (--from-env-file=/dev/stdin tidak ada di Windows): manifest Secret dibuat di memori lalu di-apply.
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($key))
@"
apiVersion: v1
kind: Secret
metadata: { name: groq-secret, namespace: changxue }
type: Opaque
data:
  GROQ_API_KEY: $b64
"@ | kubectl apply -f -
Remove-Variable key, b64

# Pod membaca env saat start: restart agar kunci baru terpakai.
kubectl -n changxue rollout restart deploy/nlp-service
Write-Host 'groq-secret tersimpan; nlp-service di-restart.'
