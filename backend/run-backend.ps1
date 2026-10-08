# Loads backend/.env into this process's environment, then starts the backend.
# Spring Boot does NOT auto-read .env - it needs real OS env vars - so without
# this (or spring-dotenv, or a manual export) SUPABASE_URL / SUPABASE_JWKS_URL
# stay blank and every authenticated endpoint returns 401.
#
# Usage (from the backend/ folder):   .\run-backend.ps1
$envFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $name, $value = $line -split "=", 2
            $value = $value.Trim().Trim('"')
            [Environment]::SetEnvironmentVariable($name.Trim(), $value, "Process")
        }
    }
    Write-Host "Loaded environment from backend/.env"
} else {
    Write-Host "No backend/.env found - booting with application.properties defaults."
}
$mvnw = Join-Path $PSScriptRoot "mvnw.cmd"
& $mvnw spring-boot:run
