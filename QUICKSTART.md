# Quick Start Guide

## Installation (5 minutes)

### Using Docker (Recommended)

1. **Start the application:**
   ```bash
   ./start.sh
   ```

   Or manually:
   ```bash
   docker-compose up -d
   ```

2. **Access the application:**
   - Frontend: http://localhost:3000
   - Backend: http://localhost:8080

### Manual Setup (Without Docker)

1. **Start MongoDB:**
   ```bash
   mongod --dbpath /path/to/data
   ```

2. **Start Backend:**
   ```bash
   cd backend
   go run cmd/api/main.go
   ```

3. **Start Frontend (in new terminal):**
   ```bash
   cd frontend
   npm start
   ```

## First Time Setup (10 minutes)

### 1. Login as Admin
- Navigate to http://localhost:3000/admin
- Enter admin key: `admin-secret-key`
- Click Login

### 2. Create Criteria
Click **Criteria** tab and add:

| Name | Description | Max Score | Weight (%) |
|------|-------------|-----------|-----------|
| Beauty | Physical appearance | 100 | 30 |
| Talent | Performance skills | 100 | 30 |
| Q&A | Question and answer | 100 | 25 |
| Poise | Stage presence | 100 | 15 |

**Total weight should equal 100%**

### 3. Add Contestants
Click **Contestants** tab and add:

| Pageant # | Name | Age | Description |
|-----------|------|-----|-------------|
| 1 | Sarah Smith | 22 | From New York |
| 2 | Jane Doe | 21 | From California |
| 3 | Emily Johnson | 23 | From Texas |

### 4. Create Judges
Click **Judges** tab and add:

| Name | Email |
|------|-------|
| Judge Maria | maria@example.com |
| Judge John | john@example.com |
| Judge Lisa | lisa@example.com |

**Important:** Copy the generated access keys! You'll need them for judges to login.

## Judge Scoring

### 1. Login as Judge
- Navigate to http://localhost:3000/judge
- Enter the access key provided by admin
- Click Login

### 2. Submit Scores
For each contestant:
1. Enter score for each criterion (0 to max score)
2. Optionally add comments
3. Click "Submit Score"
4. Repeat for all contestants

**Tip:** You can update scores before final tabulation by re-entering and clicking "Update Score"

## View Results

### As Admin
1. Click **Reports** tab
2. View three types of reports:
   - **Total Scores**: Overall rankings (default view)
   - **Judge Scores**: Breakdown by judge
   - **Criteria Scores**: Breakdown by criteria
3. Click **Print Report** to print

### Understanding the Results
- **Rank**: Position based on weighted score
- **Total Score**: Sum of all raw scores
- **Weighted Score**: Scores multiplied by criteria weights (used for ranking)
- **Average Score**: Mean score across all criteria

## Common Tasks

### Regenerate Judge Access Key
1. Go to Admin → Judges
2. Click "Regenerate Key" next to the judge
3. Copy and share the new key

### Edit Contestant Information
1. Go to Admin → Contestants
2. Click "Edit" next to the contestant
3. Update information
4. Click "Update"

### Search Contestants
1. Go to Admin → Contestants
2. Use the search box to filter by name or description

### Filter Reports
1. Go to Admin → Reports
2. Click "Judge Scores" or "Criteria Scores" tab
3. Use the dropdown to filter by specific judge or criteria

## Testing the System

### Quick Test Scenario

1. **Setup (Admin)**
   - Add 1 criteria: "Performance" (100 points, 100% weight)
   - Add 2 contestants: #1 and #2
   - Add 1 judge

2. **Score (Judge)**
   - Login with judge access key
   - Give Contestant #1: 95 points
   - Give Contestant #2: 88 points

3. **Results (Admin)**
   - Go to Reports → Total Scores
   - Should see Contestant #1 ranked first with 95 points
   - Should see Contestant #2 ranked second with 88 points

## Troubleshooting

### Can't login as admin
- Check you're using the correct admin key: `admin-secret-key`
- Clear browser cache and try again

### Judge access key not working
- Verify the key was copied correctly (no extra spaces)
- Try regenerating the key in Admin → Judges

### Scores not appearing in reports
- Ensure all judges have submitted scores
- Refresh the page
- Check browser console for errors

### Frontend not loading
- Check if backend is running: http://localhost:8080/health
- Should return: `{"status": "ok"}`
- If not, restart backend service

## Tips for Best Results

1. **Plan Your Criteria**
   - Total weight should equal 100%
   - Assign higher weights to more important criteria
   - Keep max scores consistent (e.g., all 100)

2. **Brief Your Judges**
   - Explain each criterion clearly
   - Share scoring guidelines
   - Test the system before the event

3. **Backup Your Data**
   - MongoDB data is in docker volume `mongodb_data`
   - Export using: `docker-compose exec mongodb mongodump`

4. **Print Results**
   - Use the Print button in Reports
   - Prints in a clean format without UI elements

## Next Steps

- Read the full [README.md](README.md) for detailed documentation
- Explore the API endpoints for integration
- Customize the criteria weights for your event
- Add more contestants and judges

## Support

If you encounter issues:
1. Check the logs: `docker-compose logs -f`
2. Restart services: `docker-compose restart`
3. Review the README troubleshooting section
4. Create an issue in the repository

---

**Happy Judging! 🏆**
