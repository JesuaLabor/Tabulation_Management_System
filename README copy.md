# Pageant Tabulation System

A comprehensive tabulation system for local pageant events with a Go backend using CQRS pattern and React frontend.

## Features

- **Admin Panel**
  - Manage contestants (CRUD operations)
  - Manage judges (CRUD operations with access key generation)
  - Manage scoring criteria (CRUD operations)
  - View comprehensive reports and rankings
  - Print-friendly results pages

- **Judge Panel**
  - Secure login with unique access keys
  - Score contestants based on defined criteria
  - Update scores in real-time
  - View assigned criteria and contestant information

- **Reporting**
  - Total scores with weighted calculations and rankings
  - Score breakdown by judge
  - Score breakdown by criteria
  - Contestant performance analysis

## Tech Stack

### Backend
- Go 1.21+
- CQRS Pattern (Command Query Responsibility Segregation)
- MongoDB for data persistence
- Gorilla Mux for HTTP routing
- JWT-style access key authentication

### Frontend
- React 18
- React Router for navigation
- Axios for API communication
- Responsive CSS design

## Prerequisites

- Docker and Docker Compose
- OR manually install:
  - Go 1.21+
  - Node.js 18+
  - MongoDB 7.0+

## Installation & Setup

### Option 1: Using Docker Compose (Recommended)

1. Clone the repository:
```bash
git clone <repository-url>
cd tabulation
```

2. Start the services:
```bash
docker-compose up -d
```

3. Access the application:
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:8080
   - MongoDB: mongodb://localhost:27017

### Option 2: Manual Setup

#### Backend Setup

1. Navigate to backend directory:
```bash
cd backend
```

2. Install Go dependencies:
```bash
go mod download
```

3. Create `.env` file (use `.env.example` as template):
```bash
cp .env.example .env
```

4. Edit `.env` with your configuration:
```env
MONGO_URI=mongodb://localhost:27017
DB_NAME=pageant_tabulation
PORT=8080
ADMIN_KEY=your-secret-admin-key
```

5. Start MongoDB (if not using Docker):
```bash
mongod --dbpath /path/to/data
```

6. Run the backend:
```bash
go run cmd/api/main.go
```

#### Frontend Setup

1. Navigate to frontend directory:
```bash
cd frontend
```

2. Install npm dependencies:
```bash
npm install
```

3. Create `.env` file:
```bash
echo "REACT_APP_API_URL=http://localhost:8080/api" > .env
```

4. Start the development server:
```bash
npm start
```

5. Access the application at http://localhost:3000

## Usage Guide

### Admin Access

1. Navigate to http://localhost:3000/admin
2. Login with your admin key (default: `admin-secret-key`)
3. Use the navigation to manage:
   - **Contestants**: Add pageant numbers, names, ages, and descriptions
   - **Judges**: Create judges and generate unique access keys
   - **Criteria**: Define scoring criteria with weights and max scores
   - **Reports**: View and print tabulation results

### Judge Access

1. Navigate to http://localhost:3000/judge
2. Enter the access key provided by the admin
3. View contestant list and criteria
4. Submit scores for each contestant-criteria combination
5. Update scores as needed before final tabulation

### Creating a Pageant Event

1. **Setup Criteria** (Admin)
   - Navigate to Criteria section
   - Add criteria like "Beauty", "Talent", "Q&A", etc.
   - Set max scores and percentage weights
   - Ensure total weight equals 100%

2. **Add Contestants** (Admin)
   - Go to Contestants section
   - Add each contestant with their pageant number
   - Include name, age, and description

3. **Create Judges** (Admin)
   - Navigate to Judges section
   - Add each judge with name and email
   - System generates unique access keys
   - Copy and securely share access keys with judges

4. **Judging Process** (Judges)
   - Each judge logs in with their access key
   - Scores each contestant for each criterion
   - Can update scores before final tabulation

5. **View Results** (Admin)
   - Go to Reports section
   - View total scores with rankings
   - Filter by judge or criteria
   - Print results for announcement

## API Endpoints

### Admin Endpoints (Requires Authorization: Bearer token)

#### Contestants
- `GET /api/admin/contestants` - List all contestants
- `POST /api/admin/contestants` - Create contestant
- `GET /api/admin/contestants/:id` - Get contestant by ID
- `PUT /api/admin/contestants/:id` - Update contestant
- `DELETE /api/admin/contestants/:id` - Delete contestant

#### Judges
- `GET /api/admin/judges` - List all judges
- `POST /api/admin/judges` - Create judge
- `GET /api/admin/judges/:id` - Get judge by ID
- `PUT /api/admin/judges/:id` - Update judge
- `DELETE /api/admin/judges/:id` - Delete judge
- `POST /api/admin/judges/:id/regenerate-key` - Regenerate access key

#### Criteria
- `GET /api/admin/criteria` - List all criteria
- `POST /api/admin/criteria` - Create criteria
- `GET /api/admin/criteria/:id` - Get criteria by ID
- `PUT /api/admin/criteria/:id` - Update criteria
- `DELETE /api/admin/criteria/:id` - Delete criteria

#### Reports
- `GET /api/admin/reports/total-scores` - Get ranked total scores
- `GET /api/admin/reports/judge-scores?judge_id=<id>` - Get scores by judge
- `GET /api/admin/reports/criteria-scores?criteria_id=<id>` - Get scores by criteria

### Judge Endpoints (Requires X-Access-Key header)

- `GET /api/judges/verify?access_key=<key>` - Verify access key
- `GET /api/judge/contestants` - List contestants
- `GET /api/judge/criteria` - List criteria
- `GET /api/judge/scores` - Get judge's submitted scores
- `POST /api/judge/scores` - Submit score
- `PUT /api/judge/scores/:id` - Update score

## Database Collections

### contestants
```json
{
  "_id": "ObjectId",
  "pageant_number": 1,
  "name": "Contestant Name",
  "age": 21,
  "description": "Description",
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

### judges
```json
{
  "_id": "ObjectId",
  "name": "Judge Name",
  "email": "judge@example.com",
  "access_key": "generated-key",
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

### criteria
```json
{
  "_id": "ObjectId",
  "name": "Beauty",
  "description": "Physical appearance and presentation",
  "max_score": 100,
  "weight": 30,
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

### scores
```json
{
  "_id": "ObjectId",
  "contestant_id": "ObjectId",
  "judge_id": "ObjectId",
  "criteria_id": "ObjectId",
  "score": 95.5,
  "comments": "Excellent performance",
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

## Architecture

### CQRS Pattern

The backend implements Command Query Responsibility Segregation (CQRS):

- **Commands**: Handle write operations (Create, Update, Delete)
  - Located in `backend/internal/cqrs/commands/`
  - Validate and execute state changes

- **Queries**: Handle read operations (Get, List, Reports)
  - Located in `backend/internal/cqrs/queries/`
  - Optimized for data retrieval and aggregation

### Project Structure

```
tabulation/
├── backend/
│   ├── cmd/api/              # Application entry point
│   ├── internal/
│   │   ├── cqrs/
│   │   │   ├── commands/     # Write operations
│   │   │   └── queries/      # Read operations
│   │   ├── database/         # MongoDB connection
│   │   ├── domain/models/    # Data models
│   │   ├── handlers/         # HTTP handlers
│   │   └── middleware/       # Authentication middleware
│   ├── Dockerfile
│   └── go.mod
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── admin/        # Admin components
│   │   │   └── judge/        # Judge components
│   │   ├── pages/            # Page components
│   │   ├── services/         # API services
│   │   ├── App.js
│   │   └── index.js
│   ├── Dockerfile
│   └── package.json
└── docker-compose.yml
```

## Security

- Admin panel protected by admin key authentication
- Judge access controlled by unique access keys
- CORS enabled for localhost development
- All sensitive operations require authentication
- Access keys are randomly generated and cryptographically secure

## Development

### Backend Development

```bash
cd backend
go run cmd/api/main.go
```

### Frontend Development

```bash
cd frontend
npm start
```

### Building for Production

Backend:
```bash
cd backend
go build -o pageant-api cmd/api/main.go
```

Frontend:
```bash
cd frontend
npm run build
```

## Troubleshooting

### MongoDB Connection Issues
- Ensure MongoDB is running on port 27017
- Check `MONGO_URI` in backend `.env` file
- For Docker: `docker-compose logs mongodb`

### Backend Not Starting
- Verify Go version: `go version` (should be 1.21+)
- Check port 8080 is not in use: `lsof -i :8080`
- Review logs for error messages

### Frontend Not Loading
- Verify Node.js version: `node --version` (should be 18+)
- Check port 3000 is available
- Ensure backend is running and accessible
- Clear browser cache

### CORS Errors
- Verify `REACT_APP_API_URL` in frontend `.env`
- Ensure backend CORS middleware is enabled
- Check browser console for specific errors

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License.

## Support

For issues and questions:
- Create an issue in the repository
- Contact the development team

## Future Enhancements

- Real-time score updates using WebSockets
- Advanced analytics and visualizations
- Export results to PDF/Excel
- Multi-event support
- Judge panel with comparative scoring
- Audience voting integration
- Photo upload for contestants
- Email notifications
