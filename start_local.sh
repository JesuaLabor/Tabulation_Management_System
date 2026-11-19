#!/bin/bash
# Starts everything for an event on this computer: MongoDB, the API (port 8081) and the web app
# (port 3000), reachable from phones on the same Wi-Fi. Stop it all with ./stop_all.sh.

cd "$(dirname "$0")" || exit 1

for tool in go node npm mongod; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        echo "Missing '$tool'. Install it, then run this script again."
        exit 1
    fi
done

port_in_use() {
    (echo >"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
}
for port in 8081 3000; do
    if port_in_use "$port"; then
        echo "Port $port is already in use; the system may already be running."
        echo "Run ./stop_all.sh first to restart it."
        exit 1
    fi
done

export MONGO_URI="${MONGO_URI:-mongodb://localhost:27017}"
export DB_NAME="${DB_NAME:-pageant_tabulation}"

# The admin key comes from ADMIN_KEY, or is generated once and kept in .admin-key (readable only
# by you). Anyone with this key controls the event, so it is long and random.
if [ -z "$ADMIN_KEY" ]; then
    if [ ! -s .admin-key ]; then
        (umask 077 && head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24 > .admin-key)
        NEW_ADMIN_KEY=1
    fi
    ADMIN_KEY="$(cat .admin-key)"
fi
export ADMIN_KEY

if ! port_in_use 27017; then
    echo "Starting MongoDB on port 27017..."
    mkdir -p data/db
    if ! mongod --dbpath ./data/db --logpath ./mongod_manual.log --fork >/dev/null; then
        echo "MongoDB did not start. See mongod_manual.log."
        exit 1
    fi
    for i in {1..10}; do
        if port_in_use 27017; then
            break
        fi
        sleep 0.5
    done
fi

# Get local IP
# Try to find a 192.168.x.x address first (typical home network)
LOCAL_IP=$(ip addr show | grep 'inet 192.168' | awk '{print $2}' | cut -d/ -f1 | head -n 1)

# Fallback to ip route if no 192.168 address found
if [ -z "$LOCAL_IP" ]; then
    LOCAL_IP=$(ip route get 1 | awk '{print $7;exit}')
fi

echo "Starting Backend..."
cd backend || exit 1
# Rebuild when any Go source or go.mod/go.sum is newer than the binary, not just main.go.
if [ ! -f tabulation-api ] || [ -n "$(find . \( -name '*.go' -o -name 'go.mod' -o -name 'go.sum' \) -newer tabulation-api -print -quit)" ]; then
    echo "Compiling backend..."
    go build -o tabulation-api ./cmd/api || { echo "Backend build failed"; exit 1; }
fi
PORT=8081 nohup ./tabulation-api > ../backend_local.log 2>&1 &
BACKEND_PID=$!
disown "$BACKEND_PID" 2>/dev/null || true
cd ..

# Verify backend is running and listening on port 8081
BACKEND_OK=0
for i in {1..15}; do
    if port_in_use 8081; then
        BACKEND_OK=1
        break
    fi
    if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
        echo "Backend failed to start. See backend_local.log for details."
        exit 1
    fi
    sleep 0.5
done

if [ "$BACKEND_OK" -ne 1 ]; then
    echo "Backend did not respond on port 8081 within 7 seconds. See backend_local.log."
    exit 1
fi
echo "Backend is healthy and listening on port 8081."

echo "Starting Frontend..."
cd frontend || exit 1
if [ ! -d node_modules ]; then
    echo "Installing frontend packages (first run only)..."
    npm install --no-audit --no-fund > ../frontend_install.log 2>&1 || { echo "npm install failed. See frontend_install.log."; exit 1; }
fi
# Vite listens on all interfaces (vite.config.js) and proxies /api to the backend below
API_PROXY_TARGET="http://localhost:8081" nohup npm start > ../frontend_local.log 2>&1 &
FRONTEND_PID=$!
disown "$FRONTEND_PID" 2>/dev/null || true
cd ..

# Verify frontend is running and listening on port 3000
FRONTEND_OK=0
for i in {1..15}; do
    if port_in_use 3000; then
        FRONTEND_OK=1
        break
    fi
    if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
        echo "Frontend failed to start. See frontend_local.log for details."
        exit 1
    fi
    sleep 0.5
done

if [ "$FRONTEND_OK" -ne 1 ]; then
    echo "Frontend did not respond on port 3000 within 7 seconds. See frontend_local.log."
    exit 1
fi
echo "Frontend is healthy and listening on port 3000."

echo "======================================"
echo "Services started locally!"
echo "Admin console:  http://$LOCAL_IP:3000/admin"
echo "Judge access:   http://$LOCAL_IP:3000/judge"
echo "Projector:      http://$LOCAL_IP:3000/projector"
echo "Public results: http://$LOCAL_IP:3000/results"
echo ""
if [ -n "$NEW_ADMIN_KEY" ]; then
    echo "A new admin key was created and saved in .admin-key:"
else
    echo "Admin key (saved in .admin-key):"
fi
echo "    $ADMIN_KEY"
echo "======================================"
echo "Logs: backend_local.log, frontend_local.log"
echo "To stop everything: ./stop_all.sh   (or: kill $BACKEND_PID $FRONTEND_PID)"
echo "======================================"
