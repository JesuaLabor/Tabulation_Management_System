# Nginx Reverse Proxy Setup

This setup uses nginx as a reverse proxy to serve the frontend and proxy API requests to the backend, eliminating CORS issues when sharing the site via local servers.

## What Changed

1. **nginx.conf** - Nginx configuration that:
   - Serves the React frontend on port 80
   - Proxies all `/api/*` requests to the backend service
   - Handles client-side routing for React
   - Includes CORS headers for compatibility

2. **frontend/src/services/api.js** - Updated to use relative paths (`/api` instead of `http://localhost:8080/api`)

3. **docker-compose.prod.yml** - Production deployment with nginx

4. **Dockerfile.nginx** - Multi-stage Docker build that builds the React app and serves it with nginx

## Usage

### Production Deployment (Recommended)

This approach builds the React app and serves it through nginx with API proxying:

```bash
# Build and start all services
docker-compose -f docker-compose.prod.yml up -d --build

# Access the application at http://localhost
```

All API calls will be relative (e.g., `/api/admin/contestants`) and nginx will proxy them to the backend at `http://backend:8080/api`.

### Development Mode

The original `docker-compose.yml` is still available for development:

```bash
# Start services
docker-compose up -d

# Frontend: http://localhost:3000
# Backend: http://localhost:8080
# MongoDB: localhost:27017
```

### Stopping Services

```bash
# Production
docker-compose -f docker-compose.prod.yml down

# Development
docker-compose down
```

## Architecture

```
Client Browser
    ↓
Nginx (port 80)
    ├── /          → React Frontend (static files)
    └── /api/*     → Backend (port 8080)
```

## Benefits

✅ No CORS issues - everything served from the same origin
✅ Can share via local network (http://your-ip)
✅ Production-ready setup with optimized React build
✅ Single port (80) for easy deployment
✅ Proper client-side routing support

## Environment Variables

You can override the API URL if needed by setting `REACT_APP_API_URL` in your environment before building.
