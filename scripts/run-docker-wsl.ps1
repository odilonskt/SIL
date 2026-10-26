# Script para rodar Docker via WSL Kali
# Uso: .\run-docker-wsl.ps1 up
#      .\run-docker-wsl.ps1 down
#      .\run-docker-wsl.ps1 logs

param(
    [string]$Command = "up",
    [string]$Service = ""
)

$ProjectPath = "/mnt/c/Users/User/Desktop/projeto-feedback-prod"
$WslDist = "kali-linux"

Write-Host "🐳 Docker via WSL Kali" -ForegroundColor Cyan
Write-Host ""

# Garante que Docker está rodando no WSL
Write-Host "Verificando Docker..." -ForegroundColor Yellow
$dockerReady = wsl --distribution $WslDist --user root -- docker ps > $null 2>&1
if (-not $dockerReady) {
    Write-Host "Iniciando Docker daemon no WSL..." -ForegroundColor Yellow
    wsl --distribution $WslDist --user root -- service docker start | Out-Null
    Start-Sleep -Seconds 2
}

Write-Host "✓ Docker pronto" -ForegroundColor Green
Write-Host ""

# Executa comando
switch ($Command.ToLower()) {
    "up" {
        Write-Host "🚀 Iniciando containers..." -ForegroundColor Green
        wsl --distribution $WslDist --user root -- bash -c "cd $ProjectPath && docker compose up -d"
        Start-Sleep -Seconds 3
        wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose ps"
    }

    "down" {
        Write-Host "⏹️  Parando containers..." -ForegroundColor Yellow
        wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose down"
    }

    "logs" {
        if ($Service) {
            wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose logs -f $Service"
        } else {
            wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose logs -f"
        }
    }

    "ps" {
        Write-Host "📊 Status dos containers:" -ForegroundColor Green
        wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose ps"
    }

    "shell" {
        if (-not $Service) { $Service = "backend" }
        Write-Host "🔧 Shell no container $Service" -ForegroundColor Green
        wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose exec $Service sh"
    }

    "migrate" {
        Write-Host "📦 Rodando migrations..." -ForegroundColor Green
        wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose exec backend yarn db:migrate"
    }

    "seed" {
        Write-Host "🌱 Seeding database..." -ForegroundColor Green
        wsl --distribution $WslDist -- bash -c "cd $ProjectPath && docker compose exec backend yarn db:seed"
    }

    default {
        Write-Host "Uso: .\run-docker-wsl.ps1 [comando] [serviço]" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Comandos disponíveis:" -ForegroundColor Yellow
        Write-Host "  up          - Inicia todos os containers"
        Write-Host "  down        - Para todos os containers"
        Write-Host "  ps          - Mostra status dos containers"
        Write-Host "  logs [srv]  - Mostra logs (opcional: especifique serviço)"
        Write-Host "  shell [srv] - Abre shell em um container (padrão: backend)"
        Write-Host "  migrate     - Roda migrations do banco"
        Write-Host "  seed        - Popula banco com dados iniciais"
        Write-Host ""
        Write-Host "Exemplos:" -ForegroundColor Yellow
        Write-Host "  .\run-docker-wsl.ps1 up"
        Write-Host "  .\run-docker-wsl.ps1 logs backend"
        Write-Host "  .\run-docker-wsl.ps1 shell frontend"
    }
}
