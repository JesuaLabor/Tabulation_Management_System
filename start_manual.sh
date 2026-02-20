#!/bin/bash

# Stop existing containers
echo "Stopping existing containers..."
docker rm -f pageant-mongodb pageant-backend pageant-nginx 2>/dev/null

# Create network
echo "Creating network..."
docker network create pageant-network 2>/dev/null || true

# Start MongoDB
echo "Starting MongoDB..."
docker run -d \
  --name pageant-mongodb \
  --network pageant-network \
  --restart unless-stopped \
  -p 27017:27017 \
  -e MONGO_INITDB_DATABASE=pageant_tabulation \
  -v pageant_mongodb_data:/data/db \
  mongo:7.0

# Build Backend
echo "Building Backend..."
cd backend
docker build -t pageant-backend .
cd ..

# Start Backend
echo "Starting Backend..."
docker run -d \
  --name pageant-backend \
  --network pageant-network \
  --restart unless-stopped \
  -p 8080:8080 \
  -e MONGO_URI=mongodb://pageant-mongodb:27017 \
  -e DB_NAME=pageant_tabulation \
  -e PORT=8080 \
  -e ADMIN_KEY=admin-secret-key \
  pageant-backend

# Build Nginx (Frontend + Nginx)
echo "Building Nginx (Frontend + Nginx)..."
# Correct context is current directory as per docker-compose.prod.yml
docker build -f Dockerfile.nginx -t pageant-nginx .

# Start Nginx
echo "Starting Nginx..."
docker run -d \
  --name pageant-nginx \
  --network pageant-network \
  --restart unless-stopped \
  -p 80:80 \
  pageant-nginx

echo "======================================"
echo "Pageant Tabulation System is running!"
echo "======================================"
echo "Access at: http://$(hostname -i | awk '{print $1}')"
echo "Backend at: http://$(hostname -i | awk '{print $1}'):8080"
