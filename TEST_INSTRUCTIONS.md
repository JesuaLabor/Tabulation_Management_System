# Testing Instructions

## Before Starting Tests

Make sure the system is running:
```bash
./start.sh
```

Wait 10-15 seconds for all services to start.

## Test 1: Backend Health Check

```bash
curl http://localhost:8080/health
```

Expected response:
```json
{"status": "ok"}
```

## Test 2: Admin Login

1. Open browser: http://localhost:3000/admin
2. Enter admin key: `admin-secret-key`
3. Click "Login"
4. Should see the admin dashboard with 4 tabs

## Test 3: Create Criteria

1. Click "Criteria" tab
2. Click "Add New Criteria"
3. Fill in:
   - Name: "Beauty"
   - Description: "Physical appearance and presentation"
   - Max Score: 100
   - Weight: 40
4. Click "Create"
5. Should see the criteria in the table

Repeat for:
- Name: "Talent", Weight: 35
- Name: "Q&A", Weight: 25

## Test 4: Create Contestants

1. Click "Contestants" tab
2. Click "Add New Contestant"
3. Fill in:
   - Pageant Number: 1
   - Name: "Alice Johnson"
   - Age: 22
   - Description: "From California"
4. Click "Create"

Repeat for:
- Pageant #2, "Beth Williams", Age 21
- Pageant #3, "Carol Davis", Age 23

## Test 5: Create Judge

1. Click "Judges" tab
2. Click "Add New Judge"
3. Fill in:
   - Name: "Judge Smith"
   - Email: "smith@example.com"
4. Click "Create"
5. **IMPORTANT**: Copy the access key shown (you'll need it)

Example access key: `a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6`

## Test 6: Judge Login and Scoring

1. Open new browser tab/window: http://localhost:3000/judge
2. Paste the judge access key
3. Click "Login"
4. Should see "Welcome, Judge Smith"

### Score Contestant #1

For "Alice Johnson":
1. Beauty criterion:
   - Score: 95
   - Comments: "Excellent presentation"
   - Click "Submit Score"

2. Talent criterion:
   - Score: 88
   - Comments: "Great performance"
   - Click "Submit Score"

3. Q&A criterion:
   - Score: 92
   - Comments: "Well articulated"
   - Click "Submit Score"

### Score Contestant #2

For "Beth Williams":
1. Beauty: 90
2. Talent: 95
3. Q&A: 87

### Score Contestant #3

For "Carol Davis":
1. Beauty: 87
2. Talent: 90
3. Q&A: 93

## Test 7: View Reports

1. Go back to Admin panel
2. Click "Reports" tab
3. Should see "Total Scores" view

### Expected Results

Contestant rankings (weighted):
1. Alice Johnson (should be first or second)
2. Beth Williams (should be first or second)
3. Carol Davis (should be third)

Verify:
- ✅ Rank column shows 1, 2, 3
- ✅ Total Score is calculated
- ✅ Weighted Score is shown
- ✅ Average Score is displayed

## Test 8: Judge Score Filter

1. In Reports, click "Judge Scores" tab
2. Select "Judge Smith" from dropdown
3. Should see all 3 contestants with their scores
4. Verify each contestant shows total and average

## Test 9: Criteria Score Filter

1. Click "Criteria Scores" tab
2. Select "Beauty" from dropdown
3. Should see all contestants with beauty scores only
4. Switch to "Talent" - should see talent scores
5. Switch to "Q&A" - should see Q&A scores

## Test 10: Edit Contestant

1. Go to "Contestants" tab
2. Click "Edit" next to Alice Johnson
3. Change Age to 23
4. Click "Update"
5. Verify age changed in table

## Test 11: Update Score

1. Go back to Judge panel (http://localhost:3000/judge)
2. Find Alice Johnson's Beauty score
3. Change from 95 to 96
4. Click "Update Score"
5. Go to Admin Reports
6. Verify the score updated (total score increased by 1)

## Test 12: Print Report

1. In Admin Reports → Total Scores
2. Click "Print Report" button
3. Print preview should open
4. Verify clean layout without buttons
5. Cancel print or save as PDF

## Test 13: Search Contestants

1. Go to Contestants tab
2. In search box, type "Alice"
3. Should show only Alice Johnson
4. Clear search - should show all 3 contestants

## Test 14: Regenerate Judge Access Key

1. Go to Judges tab
2. Click "Regenerate Key" next to Judge Smith
3. Should show new access key in popup
4. Copy the new key
5. Try logging in as judge with OLD key - should fail
6. Try with NEW key - should succeed

## Test 15: API Test (Optional)

### Get All Contestants
```bash
curl -H "Authorization: Bearer admin-secret-key" \
     http://localhost:8080/api/admin/contestants
```

Should return JSON array of contestants.

### Get Total Scores
```bash
curl -H "Authorization: Bearer admin-secret-key" \
     http://localhost:8080/api/admin/reports/total-scores
```

Should return ranked scores.

## Test 16: Mobile Responsiveness

1. Open browser DevTools (F12)
2. Toggle device toolbar (mobile view)
3. Navigate through admin panel
4. Check judge scoring page
5. Verify:
   - ✅ Navigation adapts
   - ✅ Tables are scrollable
   - ✅ Forms are usable
   - ✅ Buttons are tappable

## Expected Test Results

After completing all tests, you should have:
- ✅ 3 criteria (Beauty 40%, Talent 35%, Q&A 25%)
- ✅ 3 contestants (Alice, Beth, Carol)
- ✅ 1 judge (Judge Smith)
- ✅ 9 scores (3 contestants × 3 criteria)
- ✅ Complete ranking in reports
- ✅ All features working

## Common Issues & Solutions

### Issue: Can't connect to backend
**Solution**:
```bash
docker-compose ps
docker-compose logs backend
```

### Issue: Scores not showing in reports
**Solution**:
- Refresh the page
- Verify all scores were submitted
- Check browser console for errors

### Issue: Judge can't login
**Solution**:
- Verify access key is correct (no spaces)
- Try regenerating the key
- Check backend logs

### Issue: MongoDB not starting
**Solution**:
```bash
docker-compose down
docker volume rm tabulation_mongodb_data
docker-compose up -d
```

## Performance Test

### Add Multiple Contestants
1. Add 10 contestants (Pageant #1-10)
2. Create 3 judges
3. Have each judge score all contestants
4. Total: 30 contestants × 3 criteria × 3 judges = 270 scores

### Check Performance
- Reports should load in < 2 seconds
- No lag in UI
- Smooth scrolling

## Cleanup After Testing

To reset the system:
```bash
docker-compose down
docker volume rm tabulation_mongodb_data
docker-compose up -d
```

This will:
- Stop all services
- Delete all data
- Start fresh

## Success Criteria

All tests passed if:
1. ✅ Backend API responds
2. ✅ Admin can login
3. ✅ CRUD operations work for all entities
4. ✅ Judge can login with access key
5. ✅ Judge can submit scores
6. ✅ Scores can be updated
7. ✅ Reports show correct calculations
8. ✅ Filters work properly
9. ✅ Search functions correctly
10. ✅ Print layout is clean
11. ✅ Mobile responsive
12. ✅ No console errors

## Automated Testing (Future)

Consider adding:
- Unit tests for Go handlers
- Integration tests for API
- React component tests
- E2E tests with Cypress/Playwright

## Reporting Issues

If you find any issues:
1. Note the exact steps to reproduce
2. Check browser console for errors
3. Check backend logs: `docker-compose logs backend`
4. Document expected vs actual behavior
5. Create an issue in the repository

---

**Good luck with testing! 🎯**
