param(
  [Parameter(Mandatory = $true)]
  [string]$ServerOrigin
)

$ErrorActionPreference = 'Stop'
try {
  $uri = [Uri]$ServerOrigin.TrimEnd('/')
} catch {
  throw 'ServerOrigin must be a valid HTTPS origin, for example https://chat.example.com'
}

$loopback = @('localhost', '127.0.0.1', '::1')
if (($uri.Scheme -ne 'https' -and -not ($uri.Scheme -eq 'http' -and $loopback -contains $uri.Host)) -or
    $uri.UserInfo -or $uri.AbsolutePath -ne '/' -or $uri.Query -or $uri.Fragment) {
  throw 'Use an HTTPS origin without credentials, path, query, or fragment. HTTP is allowed only for loopback development.'
}

$env:VITE_API_BASE = $uri.GetLeftPart([System.UriPartial]::Authority)
Write-Host "Building Hearth desktop client for hosted API: $env:VITE_API_BASE"
npm run electron:build
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
