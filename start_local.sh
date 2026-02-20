#!/bin/bash

# Configuration
# Configuration
export MONGO_URI="mongodb://localhost:27017"
export DB_NAME="pageant_tabulation"
export ADMIN_KEY="admin-secret-key"

# Get local IP
# Try to find a 192.168.x.x address first (typical home network)
LOCAL_IP=$(ip addr show | grep 'inet 192.168' | awk '{print $2}' | cut -d/ -f1 | head -n 1)

# Fallback to ip route if no 192.168 address found
if [ -z "$LOCAL_IP" ]; then
    LOCAL_IP=$(ip route get 1 | awk '{print $7;exit}')
fi

echo "Detected Local IP: $LOCAL_IP"

echo "Starting Backend..."
cd backend
PORT=8081 go run ./cmd/api > ../backend_local.log 2>&1 &
BACKEND_PID=$!
echo "Backend running with PID $BACKEND_PID (logs: backend_local.log)"
cd ..

echo "Starting Frontend..."
cd frontend
# HOST=0.0.0.0 allows access from other devices
# REACT_APP_API_URL tells the frontend where the API is (on the network)
HOST=0.0.0.0 REACT_APP_API_URL="http://$LOCAL_IP:8081/api" BROWSER=none npm start > ../frontend_local.log 2>&1 &
FRONTEND_PID=$!
echo "Frontend running with PID $FRONTEND_PID (logs: frontend_local.log)"
cd ..

echo "======================================"
echo "Services started locally!"
echo "Backend: http://$LOCAL_IP:8081"
echo "Frontend: http://$LOCAL_IP:3000"
echo "Judge Access: http://$LOCAL_IP:3000/judge"


echo "======================================"
echo "To stop services manually, run:"
echo "kill $BACKEND_PID $FRONTEND_PID"
echo "======================================"
