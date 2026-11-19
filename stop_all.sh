#!/bin/bash

echo "Stopping Pageant Tabulation Services..."

# 1. Kill Frontend (Vite/Node)
# Find listening server process on port 3000
FRONTEND_PID=$(lsof -t -sTCP:LISTEN -i:3000)
if [ -n "$FRONTEND_PID" ]; then
    echo "Stopping Frontend (PID: $FRONTEND_PID)..."
    kill $FRONTEND_PID
else
    echo "Frontend not running."
fi

# 2. Kill Backend (Go)
# Find listening server process on port 8081
BACKEND_PID=$(lsof -t -sTCP:LISTEN -i:8081)
if [ -n "$BACKEND_PID" ]; then
    echo "Stopping Backend (PID: $BACKEND_PID)..."
    kill $BACKEND_PID
else
    echo "Backend not running."
fi

# 3. Stop MongoDB on port 27017
if (echo >"/dev/tcp/127.0.0.1/27017") >/dev/null 2>&1; then
    echo "Stopping MongoDB (port 27017)..."
    mongod --shutdown --dbpath ./data/db 2>/dev/null || {
        MONGO_PID=$(lsof -t -i:27017)
        [ -n "$MONGO_PID" ] && kill "$MONGO_PID"
    }
else
    echo "MongoDB not running on port 27017."
fi

echo "All services stopped."
