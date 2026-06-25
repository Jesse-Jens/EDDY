#!/usr/bin/env bash
# ============================================
# EDDY — Installer / De-installer / Status
# Lokale agentic AI smarthome assistent
# Versie: 1.0.0
# ============================================

set -euo pipefail

EDDY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="${HOME}/eddy-install.log"
COMPOSE_FILE="${EDDY_DIR}/docker-compose.yml"
ENV_FILE="${EDDY_DIR}/.env"
ENV_EXAMPLE="${EDDY_DIR}/.env.example"
VENV_DIR="${EDDY_DIR}/.venv"
BACKUP_DIR="${HOME}/eddy-backup-$(date +%Y%m%d-%H%M%S)"

# Kleuren
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

# ============================================
# Helpers
# ============================================

log()  { echo -e "${GREEN}[EDDY]${NC} $1"; echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$LOG_FILE"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; echo "[$(date '+%Y-%m-%d %H:%M:%S')] WARN: $1" >> "$LOG_FILE"; }
err()  { echo -e "${RED}[FOUT]${NC} $1"; echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1" >> "$LOG_FILE"; }

check_root() {
    if [[ $EUID -ne 0 ]]; then
        err "Dit script moet als root worden uitgevoerd: sudo ./install.sh"
        exit 1
    fi
}

ensure_deps() {
    if ! command -v whiptail &>/dev/null; then
        apt-get update -qq && apt-get install -y -qq whiptail
    fi
    if ! command -v curl &>/dev/null; then
        apt-get update -qq && apt-get install -y -qq curl
    fi
}

set_env() {
    local key="$1" value="$2"
    [[ ! -f "$ENV_FILE" ]] && cp "$ENV_EXAMPLE" "$ENV_FILE"
    if grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
        sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
    else
        echo "${key}=${value}" >> "$ENV_FILE"
    fi
}

get_env() {
    local key="$1" default="${2:-}"
    if [[ -f "$ENV_FILE" ]]; then
        local val
        val=$(grep "^${key}=" "$ENV_FILE" 2>/dev/null | head -1 | cut -d= -f2-)
        echo "${val:-$default}"
    else
        echo "$default"
    fi
}

progress() {
    local msg="$1"
    echo -ne "${CYAN}  ⟳ ${msg}...${NC}\r"
}

progress_done() {
    local msg="$1"
    echo -e "${GREEN}  ✓ ${msg}${NC}          "
}

# ============================================
# Detectie
# ============================================

detect_docker()   { command -v docker &>/dev/null && docker info &>/dev/null 2>&1; }
detect_compose()  { docker compose version &>/dev/null 2>&1; }
detect_ollama()   { command -v ollama &>/dev/null; }
detect_ollama_model() { command -v ollama &>/dev/null && ollama list 2>/dev/null | grep -qi "${1:-mistral}"; }
detect_ha()       { docker ps --format '{{.Names}}' 2>/dev/null | grep -q "eddy-homeassistant"; }
detect_whisper()  { [[ -d "$VENV_DIR" ]] && "$VENV_DIR/bin/python" -c "import faster_whisper" 2>/dev/null; }
detect_piper()    { command -v piper &>/dev/null || [[ -f "${EDDY_DIR}/bin/piper" ]]; }
detect_oww()      { [[ -d "$VENV_DIR" ]] && "$VENV_DIR/bin/python" -c "import openwakeword" 2>/dev/null; }
detect_nodejs()   { command -v node &>/dev/null && [[ "$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)" -ge 22 ]]; }
detect_openclaw() { command -v openclaw &>/dev/null || systemctl is-active openclaw.service &>/dev/null 2>&1; }
detect_core()     { systemctl is-active eddy-core.service &>/dev/null 2>&1; }
detect_ui()       { systemctl is-active eddy-ui.service &>/dev/null 2>&1 || [[ -d "${EDDY_DIR}/ui/node_modules" ]]; }
detect_systemd()  { systemctl list-unit-files 2>/dev/null | grep -q "eddy-core.service"; }
detect_nvidia()   { command -v nvidia-smi &>/dev/null && nvidia-smi &>/dev/null 2>&1; }
detect_venv()     { [[ -d "$VENV_DIR" ]] && [[ -f "$VENV_DIR/bin/python" ]]; }

check_port() {
    ! ss -tlnp 2>/dev/null | grep -q ":${1} "
}

# Status symbool
status_sym() {
    if "$1" 2>/dev/null; then echo -e "${GREEN}✓${NC}"; else echo -e "${RED}✗${NC}"; fi
}

# ============================================
# Configuratie dialogen
# ============================================

ask_config() {
    log "Configuratievragen starten..."

    [[ ! -f "$ENV_FILE" ]] && cp "$ENV_EXAMPLE" "$ENV_FILE"

    # Eigenaar
    local owner
    owner=$(whiptail --title "EDDY — Eigenaar" --inputbox \
        "Hoe heet de eigenaar? (EDDY noemt je zo)" 10 50 \
        "$(get_env EDDY_OWNER_NAME "meester")" \
        3>&1 1>&2 2>&3) || true
    [[ -n "$owner" ]] && set_env "EDDY_OWNER_NAME" "$owner"

    # Home Assistant
    if whiptail --title "Home Assistant" --yesno \
        "Wil je nu een Home Assistant URL en token instellen?\n\n(Kan ook later via het portaal)" 10 60; then
        local ha_url ha_token
        ha_url=$(whiptail --title "HA URL" --inputbox "Home Assistant URL:" 10 60 \
            "$(get_env HA_URL "http://localhost:8123")" 3>&1 1>&2 2>&3) || true
        [[ -n "$ha_url" ]] && set_env "HA_URL" "$ha_url"

        ha_token=$(whiptail --title "HA Token" --inputbox \
            "Long-Lived Access Token (uit HA → Profiel):" 10 70 \
            "" 3>&1 1>&2 2>&3) || true
        [[ -n "$ha_token" ]] && set_env "HA_TOKEN" "$ha_token"
    fi

    # Ollama model
    local model
    model=$(whiptail --title "LLM Model" --menu "Kies het AI model:" 14 60 3 \
        "mistral"  "Mistral 7B  — snel, goed Nederlands" \
        "llama3.1" "Llama 3.1 8B — krachtiger" \
        "both"     "Beide downloaden" \
        3>&1 1>&2 2>&3) || model="mistral"
    set_env "OLLAMA_MODEL" "$([ "$model" = "both" ] && echo "mistral" || echo "$model")"
    # bewaar keuze voor later
    INSTALL_MODEL_CHOICE="$model"

    # Whisper model
    local wmodel
    wmodel=$(whiptail --title "Whisper Model" --menu \
        "Speech-to-Text model grootte:" 14 60 4 \
        "tiny"   "Tiny   — snelst, minst accuraat" \
        "base"   "Base   — snel, redelijk" \
        "small"  "Small  — goede balans (aanbevolen)" \
        "medium" "Medium — best, langzaamst" \
        3>&1 1>&2 2>&3) || wmodel="small"
    set_env "WHISPER_MODEL" "$wmodel"

    # TTS stem
    local voice
    voice=$(whiptail --title "TTS Stem" --menu "Piper stemmodel:" 12 60 3 \
        "nl"   "Nederlands" \
        "en"   "Engels" \
        "both" "Beide" \
        3>&1 1>&2 2>&3) || voice="nl"
    INSTALL_VOICE_CHOICE="$voice"
    set_env "PIPER_VOICE" "nl_NL-mls-medium"

    # Wake word
    local ww
    ww=$(whiptail --title "Wake Word" --inputbox \
        "Wake word voor EDDY:" 10 50 \
        "$(get_env EDDY_WAKE_WORD "hey_jarvis")" \
        3>&1 1>&2 2>&3) || ww="hey_jarvis"
    set_env "EDDY_WAKE_WORD" "$ww"

    # Poortnummers
    if whiptail --title "Poorten" --yesno \
        "Standaard poorten gebruiken?\n\n  Core API:  8000\n  UI:       3000\n  HA:       8123\n  OpenClaw: 18789" 14 50; then
        set_env "EDDY_API_PORT" "8000"
        set_env "EDDY_UI_PORT" "3000"
        set_env "OPENCLAW_URL" "http://localhost:18789"
    else
        local p
        p=$(whiptail --title "Core API poort" --inputbox "EDDY Core API poort:" 10 40 "8000" 3>&1 1>&2 2>&3) || p="8000"
        set_env "EDDY_API_PORT" "$p"
        p=$(whiptail --title "UI poort" --inputbox "EDDY UI poort:" 10 40 "3000" 3>&1 1>&2 2>&3) || p="3000"
        set_env "EDDY_UI_PORT" "$p"
    fi

    # GPU detectie
    if detect_nvidia; then
        if whiptail --title "GPU Gedetecteerd" --yesno \
            "NVIDIA GPU gevonden: $(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1)\n\nGPU acceleratie inschakelen voor Whisper en Ollama?" 10 60; then
            INSTALL_GPU=true
        else
            INSTALL_GPU=false
        fi
    else
        INSTALL_GPU=false
    fi

    log "Configuratie opgeslagen in .env"
}

# ============================================
# Installatie functies
# ============================================

install_docker() {
    if detect_docker && detect_compose; then
        log "Docker al aanwezig ($(docker --version | cut -d, -f1))"
        return 0
    fi

    progress "Docker installeren"
    apt-get update -qq
    apt-get install -y -qq ca-certificates curl gnupg lsb-release

    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg 2>/dev/null
    chmod a+r /etc/apt/keyrings/docker.gpg

    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
        tee /etc/apt/sources.list.d/docker.list > /dev/null

    apt-get update -qq
    apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

    systemctl enable --now docker
    [[ -n "${SUDO_USER:-}" ]] && usermod -aG docker "$SUDO_USER"

    progress_done "Docker geïnstalleerd"
}

install_nvidia() {
    if [[ "${INSTALL_GPU:-false}" != "true" ]]; then return 0; fi
    if dpkg -l nvidia-container-toolkit &>/dev/null 2>&1; then
        log "NVIDIA Container Toolkit al aanwezig"
        return 0
    fi

    progress "NVIDIA Container Toolkit installeren"
    local dist
    dist=$(. /etc/os-release; echo "$ID$VERSION_ID")
    curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | \
        gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg 2>/dev/null
    curl -sL "https://nvidia.github.io/libnvidia-container/${dist}/libnvidia-container.list" | \
        sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' | \
        tee /etc/apt/sources.list.d/nvidia-container-toolkit.list > /dev/null

    apt-get update -qq
    apt-get install -y -qq nvidia-container-toolkit
    nvidia-ctk runtime configure --runtime=docker
    systemctl restart docker
    progress_done "NVIDIA Container Toolkit geïnstalleerd"
}

install_ollama() {
    if detect_ollama; then
        log "Ollama al aanwezig"
    else
        progress "Ollama installeren"
        curl -fsSL https://ollama.com/install.sh | sh >> "$LOG_FILE" 2>&1
        progress_done "Ollama geïnstalleerd"
    fi

    local choice="${INSTALL_MODEL_CHOICE:-mistral}"
    case "$choice" in
        mistral)
            log "Mistral 7B downloaden (dit kan 5-10 minuten duren)..."
            ollama pull mistral 2>&1 | tail -1
            ;;
        llama3.1)
            log "Llama 3.1 8B downloaden (dit kan 5-10 minuten duren)..."
            ollama pull llama3.1 2>&1 | tail -1
            ;;
        both)
            log "Mistral 7B downloaden..."
            ollama pull mistral 2>&1 | tail -1
            log "Llama 3.1 8B downloaden..."
            ollama pull llama3.1 2>&1 | tail -1
            ;;
    esac
    progress_done "LLM model(len) klaar"
}

install_homeassistant() {
    if detect_ha; then
        log "Home Assistant draait al"
        return 0
    fi
    if ! check_port 8123; then
        warn "Poort 8123 bezet — HA overgeslagen"
        return 1
    fi

    progress "Home Assistant starten"
    docker compose -f "$COMPOSE_FILE" up -d homeassistant >> "$LOG_FILE" 2>&1
    progress_done "Home Assistant gestart (http://localhost:8123)"
}

install_python_venv() {
    # Python 3.11+ venv voor faster-whisper, openWakeWord, FastAPI
    if ! command -v python3 &>/dev/null; then
        progress "Python 3.11 installeren"
        apt-get update -qq
        apt-get install -y -qq python3 python3-pip python3-venv
        progress_done "Python geïnstalleerd"
    fi

    if ! detect_venv; then
        progress "Python virtual environment aanmaken"
        python3 -m venv "$VENV_DIR"
        progress_done "venv aangemaakt"
    fi

    progress "Python dependencies installeren"
    "$VENV_DIR/bin/pip" install --quiet --upgrade pip
    "$VENV_DIR/bin/pip" install --quiet -r "${EDDY_DIR}/core/requirements.txt"

    if [[ "${INSTALL_GPU:-false}" == "true" ]]; then
        "$VENV_DIR/bin/pip" install --quiet torch --index-url https://download.pytorch.org/whl/cu121
    fi

    progress_done "Python dependencies geïnstalleerd"
}

install_whisper() {
    if detect_whisper; then
        log "faster-whisper al geïnstalleerd in venv"
        return 0
    fi

    install_python_venv
    progress "faster-whisper installeren"
    "$VENV_DIR/bin/pip" install --quiet faster-whisper
    progress_done "faster-whisper geïnstalleerd"
}

install_piper() {
    progress "Piper TTS installeren"
    mkdir -p "${EDDY_DIR}/config/piper" "${EDDY_DIR}/bin"

    local arch
    arch=$(dpkg --print-architecture)

    if [[ ! -f "${EDDY_DIR}/bin/piper" ]]; then
        local piper_url="https://github.com/rhasspy/piper/releases/latest/download/piper_linux_${arch}.tar.gz"
        curl -sL "$piper_url" | tar xz -C "${EDDY_DIR}/bin/" 2>/dev/null || {
            warn "Piper binary download mislukt — container wordt gebruikt als fallback"
            docker compose -f "$COMPOSE_FILE" up -d piper >> "$LOG_FILE" 2>&1
            set_env "PIPER_HOST" "http://localhost:10200"
            progress_done "Piper TTS (container) gestart"
            return 0
        }
    fi

    # Stemmodellen downloaden
    local voice_dir="${EDDY_DIR}/config/piper"
    local voice_choice="${INSTALL_VOICE_CHOICE:-nl}"

    if [[ "$voice_choice" == "nl" || "$voice_choice" == "both" ]]; then
        if [[ ! -f "${voice_dir}/nl_NL-mls-medium.onnx" ]]; then
            log "  Nederlands stemmodel downloaden..."
            curl -sL "https://huggingface.co/rhasspy/piper-voices/resolve/main/nl/nl_NL/mls/medium/nl_NL-mls-medium.onnx" \
                -o "${voice_dir}/nl_NL-mls-medium.onnx" 2>/dev/null || true
            curl -sL "https://huggingface.co/rhasspy/piper-voices/resolve/main/nl/nl_NL/mls/medium/nl_NL-mls-medium.onnx.json" \
                -o "${voice_dir}/nl_NL-mls-medium.onnx.json" 2>/dev/null || true
        fi
    fi
    if [[ "$voice_choice" == "en" || "$voice_choice" == "both" ]]; then
        if [[ ! -f "${voice_dir}/en_US-lessac-medium.onnx" ]]; then
            log "  Engels stemmodel downloaden..."
            curl -sL "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx" \
                -o "${voice_dir}/en_US-lessac-medium.onnx" 2>/dev/null || true
            curl -sL "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json" \
                -o "${voice_dir}/en_US-lessac-medium.onnx.json" 2>/dev/null || true
        fi
    fi

    set_env "PIPER_DATA_DIR" "${voice_dir}"
    progress_done "Piper TTS geïnstalleerd"
}

install_wakeword() {
    if detect_oww; then
        log "openWakeWord al geïnstalleerd"
        return 0
    fi

    install_python_venv
    progress "openWakeWord installeren"
    "$VENV_DIR/bin/pip" install --quiet openwakeword onnxruntime
    progress_done "openWakeWord geïnstalleerd"
}

install_nodejs() {
    if detect_nodejs; then
        log "Node.js $(node -v) al aanwezig"
        return 0
    fi

    progress "Node.js 22 LTS installeren"
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >> "$LOG_FILE" 2>&1
    apt-get install -y -qq nodejs >> "$LOG_FILE" 2>&1
    progress_done "Node.js $(node -v) geïnstalleerd"
}

install_openclaw() {
    install_nodejs

    if ! command -v openclaw &>/dev/null; then
        progress "OpenClaw installeren"
        npm install -g openclaw >> "$LOG_FILE" 2>&1 || {
            warn "OpenClaw npm install mislukt — handmatige setup"
        }
        progress_done "OpenClaw geïnstalleerd"
    else
        log "OpenClaw al aanwezig"
    fi

    # Configuratie bijwerken
    local ollama_model ollama_host
    ollama_model=$(get_env OLLAMA_MODEL "mistral")
    ollama_host=$(get_env OLLAMA_HOST "http://localhost:11434")

    mkdir -p "${EDDY_DIR}/openclaw/skills"/{homeassistant,email,calendar,web}

    if [[ -f "${EDDY_DIR}/openclaw/openclaw.json" ]]; then
        sed -i "s|\${OLLAMA_MODEL:-mistral}|${ollama_model}|g" "${EDDY_DIR}/openclaw/openclaw.json" 2>/dev/null || true
        sed -i "s|\${OLLAMA_HOST:-http://localhost:11434}|${ollama_host}|g" "${EDDY_DIR}/openclaw/openclaw.json" 2>/dev/null || true
    fi

    progress_done "OpenClaw geconfigureerd"
}

install_eddy_core() {
    install_python_venv

    progress "EDDY Core voorbereiden"
    mkdir -p "${EDDY_DIR}/core"/{voice,agent,integrations,db,tests}
    mkdir -p "${EDDY_DIR}/config/profiles"

    # __init__.py bestanden
    for d in core core/voice core/agent core/integrations core/db core/tests; do
        touch "${EDDY_DIR}/${d}/__init__.py"
    done

    progress_done "EDDY Core voorbereid"
}

install_eddy_ui() {
    install_nodejs

    progress "EDDY UI builden"
    cd "${EDDY_DIR}/ui"

    if [[ ! -d "node_modules" ]]; then
        npm install --silent >> "$LOG_FILE" 2>&1
    fi

    npm run build >> "$LOG_FILE" 2>&1 || {
        warn "UI build mislukt — dev mode wordt gebruikt"
    }

    cd "$EDDY_DIR"
    progress_done "EDDY UI gebouwd"
}

install_systemd() {
    progress "Systemd services aanmaken"

    local api_port ui_port
    api_port=$(get_env EDDY_API_PORT "8000")
    ui_port=$(get_env EDDY_UI_PORT "3000")

    # EDDY Core service
    cat > /etc/systemd/system/eddy-core.service << EOF
[Unit]
Description=EDDY Core API (FastAPI)
After=network.target ollama.service

[Service]
Type=simple
User=${SUDO_USER:-root}
WorkingDirectory=${EDDY_DIR}
ExecStart=${VENV_DIR}/bin/uvicorn core.main:app --host 0.0.0.0 --port ${api_port}
Restart=on-failure
RestartSec=5
EnvironmentFile=${ENV_FILE}

[Install]
WantedBy=multi-user.target
EOF

    # EDDY UI service
    cat > /etc/systemd/system/eddy-ui.service << EOF
[Unit]
Description=EDDY UI (Next.js)
After=network.target eddy-core.service

[Service]
Type=simple
User=${SUDO_USER:-root}
WorkingDirectory=${EDDY_DIR}/ui
ExecStart=$(command -v npx 2>/dev/null || echo "/usr/bin/npx") next start -p ${ui_port}
Restart=on-failure
RestartSec=5
Environment=NEXT_PUBLIC_API_URL=http://localhost:${api_port}
Environment=NEXT_PUBLIC_WS_URL=ws://localhost:${api_port}

[Install]
WantedBy=multi-user.target
EOF

    # OpenClaw service
    cat > /etc/systemd/system/openclaw.service << EOF
[Unit]
Description=OpenClaw AI Gateway (EDDY)
After=network.target ollama.service

[Service]
Type=simple
User=${SUDO_USER:-root}
WorkingDirectory=${EDDY_DIR}/openclaw
ExecStart=$(command -v openclaw 2>/dev/null || echo "/usr/local/bin/openclaw") serve --config ${EDDY_DIR}/openclaw/openclaw.json
Restart=on-failure
RestartSec=5
EnvironmentFile=${ENV_FILE}

[Install]
WantedBy=multi-user.target
EOF

    # HA via Docker Compose
    cat > /etc/systemd/system/eddy-ha.service << EOF
[Unit]
Description=EDDY Home Assistant (Docker)
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=${EDDY_DIR}
ExecStart=/usr/bin/docker compose -f ${COMPOSE_FILE} up -d homeassistant
ExecStop=/usr/bin/docker compose -f ${COMPOSE_FILE} stop homeassistant

[Install]
WantedBy=multi-user.target
EOF

    systemctl daemon-reload
    systemctl enable eddy-core.service eddy-ui.service openclaw.service eddy-ha.service 2>/dev/null || true
    systemctl start eddy-core.service eddy-ui.service 2>/dev/null || true
    systemctl start openclaw.service 2>/dev/null || true

    progress_done "Systemd services aangemaakt en gestart"
}

# ============================================
# De-installatie functies
# ============================================

backup_data() {
    log "Backup maken naar ${BACKUP_DIR}..."
    mkdir -p "$BACKUP_DIR"

    # Database
    [[ -f "${EDDY_DIR}/eddy.db" ]] && cp "${EDDY_DIR}/eddy.db" "$BACKUP_DIR/"
    [[ -f "/data/eddy.db" ]] && cp "/data/eddy.db" "$BACKUP_DIR/" 2>/dev/null || true

    # .env
    [[ -f "$ENV_FILE" ]] && cp "$ENV_FILE" "$BACKUP_DIR/"

    # Config profielen
    [[ -d "${EDDY_DIR}/config/profiles" ]] && cp -r "${EDDY_DIR}/config/profiles" "$BACKUP_DIR/" 2>/dev/null || true

    log "Backup opgeslagen: ${BACKUP_DIR}"
}

uninstall_systemd() {
    for svc in eddy-core eddy-ui openclaw eddy-ha; do
        if systemctl list-unit-files 2>/dev/null | grep -q "${svc}.service"; then
            systemctl stop "${svc}.service" 2>/dev/null || true
            systemctl disable "${svc}.service" 2>/dev/null || true
            rm -f "/etc/systemd/system/${svc}.service"
        fi
    done
    systemctl daemon-reload
    log "Systemd services verwijderd"
}

uninstall_ui() {
    rm -rf "${EDDY_DIR}/ui/node_modules" "${EDDY_DIR}/ui/.next"
    log "EDDY UI build verwijderd"
}

uninstall_core() {
    rm -rf "$VENV_DIR"
    log "EDDY Core venv verwijderd"
}

uninstall_openclaw() {
    npm uninstall -g openclaw 2>/dev/null || true
    log "OpenClaw verwijderd"
}

uninstall_piper() {
    rm -f "${EDDY_DIR}/bin/piper"
    docker stop eddy-piper 2>/dev/null && docker rm eddy-piper 2>/dev/null || true
    log "Piper verwijderd"
}

uninstall_ollama() {
    if ! detect_ollama; then
        warn "Ollama niet gevonden"
        return 0
    fi

    if whiptail --title "Ollama" --yesno \
        "Modellen zijn groot — zeker verwijderen?\n(Kan lang duren om opnieuw te downloaden)" 10 55; then
        systemctl stop ollama 2>/dev/null || true
        systemctl disable ollama 2>/dev/null || true
        rm -f /usr/local/bin/ollama
        rm -rf /usr/share/ollama
        userdel -r ollama 2>/dev/null || true
        groupdel ollama 2>/dev/null || true
        rm -f /etc/systemd/system/ollama.service
        systemctl daemon-reload
        log "Ollama en modellen verwijderd"
    fi
}

uninstall_ha() {
    if whiptail --title "Home Assistant" --yesno \
        "LET OP: dit verwijdert je volledige HA configuratie en data!\n\nDoorgaan?" 10 60; then
        docker stop eddy-homeassistant 2>/dev/null || true
        docker rm eddy-homeassistant 2>/dev/null || true
        docker volume rm eddy_ha_config 2>/dev/null || true
        log "Home Assistant en data verwijderd"
    else
        docker stop eddy-homeassistant 2>/dev/null || true
        docker rm eddy-homeassistant 2>/dev/null || true
        log "Home Assistant container verwijderd (data bewaard in volume)"
    fi
}

uninstall_docker() {
    if whiptail --title "Docker verwijderen" --yesno \
        "Dit stopt ALLE Docker containers op dit systeem!\n\nWeet je het zeker?" 10 55; then
        docker compose -f "$COMPOSE_FILE" down 2>/dev/null || true
        apt-get purge -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin 2>/dev/null || true
        apt-get autoremove -y -qq 2>/dev/null || true
        log "Docker verwijderd"
    fi
}

# ============================================
# Status Check (--check)
# ============================================

run_check() {
    echo ""
    echo -e "${BOLD}${CYAN}  EDDY Status Check${NC}"
    echo -e "${DIM}  ─────────────────────────────────────────${NC}"
    echo ""

    # Component status
    local c_docker c_ollama c_ha c_whisper c_piper c_oww c_openclaw c_core c_ui c_systemd
    c_docker=$(status_sym detect_docker)
    c_ollama=$(status_sym detect_ollama)
    c_ha=$(status_sym detect_ha)
    c_whisper=$(status_sym detect_whisper)
    c_piper=$(status_sym detect_piper)
    c_oww=$(status_sym detect_oww)
    c_openclaw=$(status_sym detect_openclaw)
    c_core=$(status_sym detect_core)
    c_ui=$(status_sym detect_ui)
    c_systemd=$(status_sym detect_systemd)

    local ollama_model_info=""
    if detect_ollama; then
        local models
        models=$(ollama list 2>/dev/null | tail -n+2 | awk '{print $1}' | tr '\n' ', ' | sed 's/,$//')
        [[ -n "$models" ]] && ollama_model_info=" (${models})"
    fi

    local api_port ui_port
    api_port=$(get_env EDDY_API_PORT "8000")
    ui_port=$(get_env EDDY_UI_PORT "3000")

    printf "  %-18s %b %s\n" "Docker" "$c_docker" "$(detect_docker && echo 'actief' || echo 'niet gevonden')"
    printf "  %-18s %b %s\n" "Ollama" "$c_ollama" "$(detect_ollama && echo "actief${ollama_model_info}" || echo 'niet gevonden')"
    printf "  %-18s %b %s\n" "Home Assistant" "$c_ha" "$(detect_ha && echo 'actief  (http://localhost:8123)' || echo 'niet actief')"
    printf "  %-18s %b %s\n" "faster-whisper" "$c_whisper" "$(detect_whisper && echo 'geïnstalleerd' || echo 'niet gevonden')"
    printf "  %-18s %b %s\n" "Piper TTS" "$c_piper" "$(detect_piper && echo 'geïnstalleerd' || echo 'niet gevonden')"
    printf "  %-18s %b %s\n" "openWakeWord" "$c_oww" "$(detect_oww && echo 'geïnstalleerd' || echo 'niet gevonden')"
    printf "  %-18s %b %s\n" "OpenClaw" "$c_openclaw" "$(detect_openclaw && echo 'actief  (poort 18789)' || echo 'niet actief')"
    printf "  %-18s %b %s\n" "EDDY Core API" "$c_core" "$(detect_core && echo "actief  (http://localhost:${api_port})" || echo 'niet actief')"
    printf "  %-18s %b %s\n" "EDDY UI" "$c_ui" "$(detect_ui && echo "actief  (http://localhost:${ui_port})" || echo 'niet actief')"
    printf "  %-18s %b %s\n" "Systemd" "$c_systemd" "$(detect_systemd && echo 'services enabled' || echo 'niet geconfigureerd')"

    # Verbinding checks
    echo ""
    echo -e "  ${BOLD}Verbindingen:${NC}"

    # HA connectie
    local ha_url ha_token
    ha_url=$(get_env HA_URL "http://localhost:8123")
    ha_token=$(get_env HA_TOKEN "")
    if [[ -n "$ha_token" ]] && curl -sf -H "Authorization: Bearer ${ha_token}" "${ha_url}/api/" &>/dev/null; then
        echo -e "  Home Assistant  ${GREEN}✓${NC} bereikbaar en token geldig"
    elif curl -sf "${ha_url}" &>/dev/null; then
        echo -e "  Home Assistant  ${YELLOW}~${NC} bereikbaar, token niet ingesteld/ongeldig"
    else
        echo -e "  Home Assistant  ${RED}✗${NC} niet bereikbaar op ${ha_url}"
    fi

    # Ollama connectie
    if curl -sf "http://localhost:11434/api/tags" &>/dev/null; then
        echo -e "  Ollama          ${GREEN}✓${NC} reageert op /api/tags"
    else
        echo -e "  Ollama          ${RED}✗${NC} niet bereikbaar"
    fi

    # OpenClaw
    if curl -sf "http://localhost:18789/health" &>/dev/null; then
        echo -e "  OpenClaw        ${GREEN}✓${NC} gateway online"
    else
        echo -e "  OpenClaw        ${RED}✗${NC} niet bereikbaar"
    fi

    # Core API
    if curl -sf "http://localhost:${api_port}/health" &>/dev/null; then
        echo -e "  EDDY Core       ${GREEN}✓${NC} API online"

        # Tablets ophalen
        local status_json
        status_json=$(curl -sf "http://localhost:${api_port}/status" 2>/dev/null || echo "{}")
        local tablet_count
        tablet_count=$(echo "$status_json" | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d.get('connected_tablets',[])))" 2>/dev/null || echo "0")

        if [[ "$tablet_count" -gt 0 ]]; then
            echo ""
            echo -e "  ${BOLD}Tablets online: ${tablet_count}${NC}"
            echo "$status_json" | python3 -c "
import sys, json
d = json.load(sys.stdin)
for t in d.get('connected_tablets', []):
    print(f'    - {t[:8]}...')
" 2>/dev/null || true
        fi
    else
        echo -e "  EDDY Core       ${RED}✗${NC} niet bereikbaar"
    fi

    # Eindoordeel
    echo ""
    if detect_docker && detect_ollama && detect_core; then
        echo -e "  ${GREEN}${BOLD}EDDY is operationeel.${NC}"
    elif detect_docker || detect_ollama; then
        echo -e "  ${YELLOW}${BOLD}EDDY is gedeeltelijk geïnstalleerd.${NC}"
    else
        echo -e "  ${RED}${BOLD}EDDY is niet geïnstalleerd.${NC}"
    fi

    echo -e "${DIM}  ─────────────────────────────────────────${NC}"
    echo ""
}

# ============================================
# Afsluitscherm
# ============================================

print_finish() {
    local api_port ui_port
    api_port=$(get_env EDDY_API_PORT "8000")
    ui_port=$(get_env EDDY_UI_PORT "3000")

    echo ""
    echo -e "${BOLD}${CYAN}"
    echo "  ╔══════════════════════════════════════════════════╗"
    echo "  ║           EDDY is geïnstalleerd                  ║"
    echo "  ╠══════════════════════════════════════════════════╣"
    echo "  ║                                                  ║"
    echo "  ║  Beheerportaal:  http://localhost:${ui_port}/portal       ║"
    echo "  ║  EDDY Display:   http://localhost:${ui_port}/face         ║"
    echo "  ║  Core API:       http://localhost:${api_port}             ║"
    echo "  ║  Home Assistant: http://localhost:8123             ║"
    echo "  ║                                                  ║"
    echo "  ║  Eerste stappen:                                 ║"
    echo "  ║  1. Open het beheerportaal                       ║"
    echo "  ║  2. Stel HA URL en token in                      ║"
    echo "  ║  3. Koppel entities aan spraakcommando's         ║"
    echo "  ║  4. Open /face op je tablet                      ║"
    echo "  ║  5. Zeg \"Hey EDDY\" om te beginnen                ║"
    echo "  ║                                                  ║"
    echo "  ║  Status check: ./install.sh --check              ║"
    echo "  ╚══════════════════════════════════════════════════╝"
    echo -e "${NC}"
    echo -e "  ${DIM}Log: ${LOG_FILE}${NC}"
    echo ""
}

# ============================================
# Menu's
# ============================================

menu_install() {
    # Detectie status bepalen voor checklist
    local d_docker d_ollama d_ha d_whisper d_piper d_oww d_node d_oc d_core d_ui d_sys
    d_docker="ON";  detect_docker  && d_docker="OFF"
    d_ollama="ON";  detect_ollama  && d_ollama="OFF"
    d_ha="ON";      detect_ha      && d_ha="OFF"
    d_whisper="ON"; detect_whisper && d_whisper="OFF"
    d_piper="ON";   detect_piper   && d_piper="OFF"
    d_oww="ON";     detect_oww     && d_oww="OFF"
    d_node="ON";    detect_nodejs  && d_node="OFF"
    d_oc="ON";      detect_openclaw && d_oc="OFF"
    d_core="ON";    detect_core    && d_core="OFF"
    d_ui="ON";      detect_ui      && d_ui="OFF"
    d_sys="ON";     detect_systemd && d_sys="OFF"

    # Labels met detectie status
    local l_docker="Docker + Compose"; detect_docker && l_docker="Docker + Compose [GEDETECTEERD]"
    local l_ollama="Ollama + LLM model"; detect_ollama && l_ollama="Ollama [GEDETECTEERD — model toevoegen?]"
    local l_ha="Home Assistant"; detect_ha && l_ha="Home Assistant [DRAAIT AL]"

    local choices
    choices=$(whiptail --title "EDDY — Installatie" --checklist \
        "Selecteer componenten (al gedetecteerde staan uit):\n(Spatie = selecteren, Enter = bevestigen)" 24 74 12 \
        "docker"    "$l_docker"                                "$d_docker" \
        "nvidia"    "NVIDIA GPU ondersteuning"                 "$(detect_nvidia && echo ON || echo OFF)" \
        "ollama"    "$l_ollama"                                "$d_ollama" \
        "ha"        "$l_ha"                                    "$d_ha" \
        "whisper"   "faster-whisper (STT)"                     "$d_whisper" \
        "piper"     "Piper TTS + stemmodel"                    "$d_piper" \
        "oww"       "openWakeWord"                             "$d_oww" \
        "nodejs"    "Node.js 22+"                              "$d_node" \
        "openclaw"  "OpenClaw (agentic gateway)"               "$d_oc" \
        "core"      "EDDY Core (FastAPI)"                      "ON" \
        "ui"        "EDDY UI (React)"                          "ON" \
        "systemd"   "Systemd services (autostart)"             "ON" \
        3>&1 1>&2 2>&3) || { log "Installatie geannuleerd"; return; }

    # Configuratievragen
    ask_config

    # .env + directories klaarzetten
    [[ ! -f "$ENV_FILE" ]] && cp "$ENV_EXAMPLE" "$ENV_FILE"
    mkdir -p "${EDDY_DIR}/config"/{profiles,piper,whisper}

    echo ""
    log "Installatie gestart..."
    echo ""

    # Installatie in volgorde
    for choice in $choices; do
        choice=$(echo "$choice" | tr -d '"')
        case "$choice" in
            docker)   install_docker ;;
            nvidia)   install_nvidia ;;
            ollama)   install_ollama ;;
            ha)       install_homeassistant ;;
            whisper)  install_whisper ;;
            piper)    install_piper ;;
            oww)      install_wakeword ;;
            nodejs)   install_nodejs ;;
            openclaw) install_openclaw ;;
            core)     install_eddy_core ;;
            ui)       install_eddy_ui ;;
            systemd)  install_systemd ;;
        esac
    done

    echo ""
    log "Installatie voltooid!"
    print_finish
}

menu_uninstall() {
    # Alleen geïnstalleerde componenten tonen
    local items=()
    detect_systemd  && items+=("systemd"  "Systemd services"      OFF)
    detect_ui       && items+=("ui"       "EDDY UI"               OFF)
    detect_core     && items+=("core"     "EDDY Core + venv"      OFF)
    detect_openclaw && items+=("openclaw" "OpenClaw"              OFF)
    detect_oww      && items+=("oww"      "openWakeWord"          OFF)
    detect_piper    && items+=("piper"    "Piper TTS"             OFF)
    detect_whisper  && items+=("whisper"  "faster-whisper"        OFF)
    detect_ha       && items+=("ha"       "Home Assistant + DATA" OFF)
    detect_ollama   && items+=("ollama"   "Ollama + modellen"     OFF)
    detect_docker   && items+=("docker"   "Docker (ALLES stopt)"  OFF)

    if [[ ${#items[@]} -eq 0 ]]; then
        whiptail --title "De-installatie" --msgbox "Geen EDDY componenten gevonden om te verwijderen." 8 50
        return
    fi

    local choices
    choices=$(whiptail --title "EDDY — De-installatie" --checklist \
        "Selecteer wat je wilt verwijderen:" 20 60 ${#items[@]} \
        "${items[@]}" \
        3>&1 1>&2 2>&3) || { log "De-installatie geannuleerd"; return; }

    [[ -z "$choices" ]] && return

    # Data bewaren?
    local keep_data=false
    if whiptail --title "Data bewaren?" --yesno \
        "Wil je command mappings, kamer config en profielen BEWAREN?\n\n(Backup wordt gemaakt naar ~/eddy-backup-...)" 12 60; then
        keep_data=true
        backup_data
    fi

    if ! whiptail --title "Laatste bevestiging" --yesno \
        "De geselecteerde componenten worden nu verwijderd.\n\nDoorgaan?" 10 50; then
        log "De-installatie geannuleerd"
        return
    fi

    echo ""
    for choice in $choices; do
        choice=$(echo "$choice" | tr -d '"')
        case "$choice" in
            systemd)  uninstall_systemd ;;
            ui)       uninstall_ui ;;
            core)     uninstall_core ;;
            openclaw) uninstall_openclaw ;;
            oww)      log "openWakeWord verwijderd (via venv)" ;;
            piper)    uninstall_piper ;;
            whisper)  log "faster-whisper verwijderd (via venv)" ;;
            ha)       uninstall_ha ;;
            ollama)   uninstall_ollama ;;
            docker)   uninstall_docker ;;
        esac
    done

    echo ""
    log "De-installatie voltooid."
    $keep_data && log "Backup beschikbaar: ${BACKUP_DIR}"
    echo ""
}

# ============================================
# Banner
# ============================================

print_banner() {
    echo -e "${BOLD}${CYAN}"
    echo "  ███████╗██████╗ ██████╗ ██╗   ██╗"
    echo "  ██╔════╝██╔══██╗██╔══██╗╚██╗ ██╔╝"
    echo "  █████╗  ██║  ██║██║  ██║ ╚████╔╝ "
    echo "  ██╔══╝  ██║  ██║██║  ██║  ╚██╔╝  "
    echo "  ███████╗██████╔╝██████╔╝   ██║   "
    echo "  ╚══════╝╚═════╝ ╚═════╝    ╚═╝   "
    echo -e "${NC}"
    echo -e "  ${BOLD}Lokale AI Smarthome Assistent${NC}"
    echo -e "  ${DIM}v1.0.0 — Ubuntu 22.04/24.04${NC}"
    echo ""
}

# ============================================
# Hoofdprogramma
# ============================================

main() {
    # --check flag
    if [[ "${1:-}" == "--check" ]]; then
        run_check
        exit 0
    fi

    check_root
    ensure_deps
    print_banner

    local action
    action=$(whiptail --title "EDDY — Hoofdmenu" --menu \
        "Wat wil je doen?" 14 50 4 \
        "1" "Installeren" \
        "2" "De-installeren" \
        "3" "Status controleren" \
        "4" "Afsluiten" \
        3>&1 1>&2 2>&3) || { echo "Afgebroken."; exit 0; }

    case "$action" in
        1) menu_install ;;
        2) menu_uninstall ;;
        3) run_check ;;
        4) echo "Tot ziens."; exit 0 ;;
    esac
}

main "$@"
