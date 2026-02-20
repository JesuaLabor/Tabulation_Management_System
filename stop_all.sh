#!/bin/bash

echo "Stopping Pageant Tabulation Services..."

# 1. Kill Frontned (React)
# Find process running on port 3000 or by name
FRONTEND_PID=$(lsof -t -i:3000)
if [ ! -z "$FRONTEND_PID" ]; then
    echo "Stopping Frontend (PID: $FRONTEND_PID)..."
    kill $FRONTEND_PID
else
    echo "Frontend not running."
fi

# 2. Kill Backend (Go)
# Find process running on port 8081
BACKEND_PID=$(lsof -t -i:8081)
if [ ! -z "$BACKEND_PID" ]; then
    echo "Stopping Backend (PID: $BACKEND_PID)..."
    kill $BACKEND_PID
else
    echo "Backend not running."
fi

# 3. Stop MongoDB
if pgrep -x "mongod" > /dev/null
then
    echo "Stopping MongoDB..."
    mongod --shutdown --dbpath ./data/db
else
    echo "MongoDB not running."
fi

echo "All services stopped."
