#!/usr/bin/env bash
set -euo pipefail

SERVER_NAME="${1:-_}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVER_DIR="$PROJECT_DIR/server"
CLIENT_DIR="$PROJECT_DIR/client"
APP_USER="${SUDO_USER:-$USER}"

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  SUDO="sudo"
else
  SUDO=""
fi

echo "==> Validating environment configuration..."
if [ ! -f "$SERVER_DIR/.env" ]; then
  echo "ERROR: $SERVER_DIR/.env not found."
  echo "Copy server/.env.example to server/.env and configure GEMINI_API_KEY, DJANGO_SECRET_KEY, DEBUG=False, and ALLOWED_HOSTS before running this script."
  exit 1
fi

echo "==> Installing system dependencies (Python, Nginx, Git, Curl)..."
$SUDO apt-get update -y
$SUDO apt-get install -y python3 python3-venv python3-pip nginx git curl ca-certificates

NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
  if [ "$NODE_MAJOR" -ge 22 ]; then
    NEED_NODE=0
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  echo "==> Installing Node.js 22.x..."
  if [ -n "$SUDO" ]; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | $SUDO -E bash -
  else
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  fi
  $SUDO apt-get install -y nodejs
fi

echo "==> Setting up Python virtual environment & installing dependencies..."
python3 -m venv "$SERVER_DIR/venv"
"$SERVER_DIR/venv/bin/pip" install --upgrade pip
"$SERVER_DIR/venv/bin/pip" install -r "$SERVER_DIR/requirements.txt"

echo "==> Applying Django database migrations..."
"$SERVER_DIR/venv/bin/python" "$SERVER_DIR/manage.py" migrate --noinput

TOTAL_MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
ACTIVE_SWAP="$(swapon --show --noheadings || true)"
if [ "$TOTAL_MEM_MB" -le 1024 ] && [ -z "$ACTIVE_SWAP" ]; then
  echo "==> Detected <= 1 GB RAM (${TOTAL_MEM_MB} MB) with no swap; creating 2 GB /swapfile..."
  if [ ! -f /swapfile ]; then
    $SUDO fallocate -l 2G /swapfile || $SUDO dd if=/dev/zero of=/swapfile bs=1M count=2048
    $SUDO chmod 600 /swapfile
    $SUDO mkswap /swapfile
  fi
  $SUDO swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
  fi
fi

echo "==> Building React frontend (client/dist)..."
cd "$CLIENT_DIR"
npm ci
npm run build

# Ensure Nginx (www-data) can traverse parent folders and serve client/dist
chmod o+x "$(dirname "$PROJECT_DIR")" 2>/dev/null || true
chmod o+rx "$PROJECT_DIR" "$CLIENT_DIR"
chmod -R a+rX "$CLIENT_DIR/dist"

echo "==> Writing systemd service (/etc/systemd/system/resumelens.service)..."
$SUDO tee /etc/systemd/system/resumelens.service >/dev/null <<EOF
[Unit]
Description=ResumeLens AI Gunicorn Daemon
After=network.target

[Service]
User=$APP_USER
Group=www-data
WorkingDirectory=$SERVER_DIR
EnvironmentFile=$SERVER_DIR/.env
ExecStart=$SERVER_DIR/venv/bin/gunicorn resumelens_backend.wsgi:application --bind 127.0.0.1:8000 --workers 3 --timeout 120
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

echo "==> Writing Nginx site configuration (/etc/nginx/sites-available/resumelens)..."
$SUDO tee /etc/nginx/sites-available/resumelens >/dev/null <<EOF
server {
    listen 80;
    server_name $SERVER_NAME;

    client_max_body_size 10M;

    root $CLIENT_DIR/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

$SUDO ln -sf /etc/nginx/sites-available/resumelens /etc/nginx/sites-enabled/resumelens
$SUDO rm -f /etc/nginx/sites-enabled/default

echo "==> Testing Nginx configuration & restarting services..."
$SUDO nginx -t
$SUDO systemctl daemon-reload
$SUDO systemctl enable resumelens
$SUDO systemctl restart resumelens
$SUDO systemctl enable nginx
$SUDO systemctl restart nginx

echo "==> Deployment complete! App is live on http://$SERVER_NAME"
