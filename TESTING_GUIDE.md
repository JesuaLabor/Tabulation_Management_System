# Testing Guide for Score Validation Improvements

## Quick Test Checklist

Use this guide to verify all improvements are working correctly.

## Prerequisites

1. Start the backend server: `./backend/tabulation-api` or `docker-compose up`
2. Start the frontend: `cd frontend && npm start`
3. Login as admin (default key: `admin-secret-key`)

---

## Test 1: Weight Sum Validation ✅

### Test 1.1: Valid Weight Sum (Should Succeed)

**Steps**:
1. Navigate to Admin Panel → Criteria Manager
2. Create Round: "Test Round 1"
3. Add Criteria:
   - Name: "Beauty", Weight: 40%, Max Score: 10
   - Name: "Intelligence", Weight: 30%, Max Score: 10
   - Name: "Talent", Weight: 30%, Max Score: 10
4. Click Save on each

**Expected Result**: ✅ All criteria saved successfully (weights sum to 100%)

---

### Test 1.2: Invalid Weight Sum (Should Fail)

**Steps**:
1. Try to add a 4th criterion to the same round:
   - Name: "Extra", Weight: 10%, Max Score: 10
2. Click Save

**Expected Result**: ❌ Error message: 
```
"criteria weights must sum to 100% for a round (current sum would be 110.00%)"
```

---

### Test 1.3: Update Causing Invalid Sum (Should Fail)

**Steps**:
1. Edit "Beauty" criterion
2. Change weight from 40% to 50%
3. Click Save

**Expected Result**: ❌ Error message:
```
"criteria weights must sum to 100% for a round (current sum would be 110.00%)"
```

---

### Test 1.4: Valid Weight Update (Should Succeed)

**Steps**:
1. Edit "Beauty" criterion
2. Change weight from 40% to 35%
3. Edit "Intelligence" criterion
4. Change weight from 30% to 35%
5. (Beauty 35% + Intelligence 35% + Talent 30% = 100%)

**Expected Result**: ✅ Both updates successful

---

## Test 2: Score Range Validation ✅

### Test 2.1: Valid Score Within Range (Should Succeed)

**Steps**:
1. Login as a Judge
2. Select a contestant
3. For "Beauty" criterion (Max Score: 10):
   - Enter score: 8.5
4. Click Submit

**Expected Result**: ✅ "Score submitted successfully"

---

### Test 2.2: Score Exceeds Maximum (Should Fail)

**Steps**:
1. For "Intelligence" criterion (Max Score: 10):
   - Enter score: 12.5
2. Click Submit

**Expected Result**: ❌ Error message:
```
"score 12.50 exceeds maximum allowed score of 10.00 for this criterion"
```

---

### Test 2.3: Negative Score (Should Fail)

**Steps**:
1. For "Talent" criterion:
   - Enter score: -5
2. Click Submit

**Expected Result**: ❌ Error message:
```
"score cannot be negative"
```

---

### Test 2.4: Zero Score (Should Succeed)

**Steps**:
1. Enter score: 0
2. Click Submit

**Expected Result**: ✅ Score saved (0 is valid)

---

### Test 2.5: Maximum Score (Should Succeed)

**Steps**:
1. Enter score: 10.0
2. Click Submit

**Expected Result**: ✅ Score saved

---

## Test 3: Duplicate Score Prevention ✅

### Test 3.1: Initial Score Submission

**Steps**:
1. Login as Judge 1
2. Score Contestant #1 on "Beauty":
   - Score: 8.0
   - Comments: "Good performance"
3. Click Submit

**Expected Result**: ✅ "Score submitted successfully"

---

### Test 3.2: Duplicate Submission (Auto-Update)

**Steps**:
1. Still as Judge 1, score Contestant #1 on "Beauty" again:
   - Score: 9.0
   - Comments: "Actually excellent!"
2. Click Submit

**Expected Result**: 
- ✅ "Score updated successfully" (or similar message)
- No duplicate score created
- Previous score (8.0) replaced with new score (9.0)

---

### Test 3.3: Verify No Duplicate in Database

**Steps**:
1. Go to Admin Panel → Reports
2. View "Judge Scores" filtered by Judge 1
3. Look for Contestant #1, Beauty criterion

**Expected Result**: Only ONE score shown (9.0, not both 8.0 and 9.0)

---

## Test 4: Audit Trail Verification ✅

### Test 4.1: Check Audit Log Creation

**Note**: This requires MongoDB access. Use MongoDB Compass or mongo shell.

**MongoDB Query**:
```javascript
db.audit_logs.find({
  entity_type: "score"
}).sort({timestamp: -1}).limit(5)
```

**Expected Result**: Recent score submissions showing:
- `action`: "create" or "update"
- `user_type`: "judge"
- `changes`: Object showing what changed
- `timestamp`: Recent timestamp

---

### Test 4.2: Verify Update Audit Entry

**Steps**:
1. After Test 3.2 (duplicate submission)
2. Query audit logs:
```javascript
db.audit_logs.findOne({
  entity_type: "score",
  action: "update",
  "changes.score": {$exists: true}
})
```

**Expected Result**: Audit entry showing:
```javascript
{
  entity_type: "score",
  action: "update",
  user_type: "judge",
  changes: {
    score: "8.00 -> 9.00",
    comments: "Good performance -> Actually excellent!"
  },
  timestamp: ISODate("...")
}
```

---

## Test 5: Score Calculations ✅

### Test 5.1: Setup Test Data

**Create**:
- 2 Contestants: A (#1), B (#2)
- 1 Round: "Finals"
- 3 Criteria:
  - Beauty: 40% weight, Max 10
  - Intelligence: 30% weight, Max 10
  - Talent: 30% weight, Max 10
- 3 Judges

**Scores**:

**Contestant A:**
| Criterion | Judge 1 | Judge 2 | Judge 3 |
|-----------|---------|---------|---------|
| Beauty    | 9       | 8       | 9       |
| Intelligence | 8    | 9       | 7       |
| Talent    | 7       | 8       | 9       |

**Contestant B:**
| Criterion | Judge 1 | Judge 2 | Judge 3 |
|-----------|---------|---------|---------|
| Beauty    | 8       | 7       | 8       |
| Intelligence | 9    | 9       | 9       |
| Talent    | 9       | 9       | 9       |

---

### Test 5.2: Verify Total Scores

**Steps**:
1. Admin Panel → Reports → Total Scores

**Expected Calculations**:

**Contestant A:**
- Beauty total: 9+8+9 = 26, weighted: 26×0.4 = 10.4
- Intelligence total: 8+9+7 = 24, weighted: 24×0.3 = 7.2
- Talent total: 7+8+9 = 24, weighted: 24×0.3 = 7.2
- **Total Score**: 74
- **Weighted Score**: 24.8
- **Average Score**: 74/9 = 8.22

**Contestant B:**
- Beauty total: 8+7+8 = 23, weighted: 23×0.4 = 9.2
- Intelligence total: 9+9+9 = 27, weighted: 27×0.3 = 8.1
- Talent total: 9+9+9 = 27, weighted: 27×0.3 = 8.1
- **Total Score**: 77
- **Weighted Score**: 25.4
- **Average Score**: 77/9 = 8.56

**Expected Ranking**:
1. Contestant B (Weighted: 25.4)
2. Contestant A (Weighted: 24.8)

---

### Test 5.3: Verify Round Report

**Steps**:
1. Reports → Round Scores → Select "Finals"

**Expected Result**: Same rankings as Total Scores (since only one round)

---

### Test 5.4: Verify Criteria Report

**Steps**:
1. Reports → Criteria Scores → Select "Beauty"

**Expected Result**:
- Contestant A: Total 26, Average 8.67
- Contestant B: Total 23, Average 7.67

---

### Test 5.5: Verify Judge Report

**Steps**:
1. Reports → Judge Scores → Select "Judge 1"

**Expected Result**:

**Contestant A (Judge 1 scores):**
- Beauty: 9
- Intelligence: 8
- Talent: 7
- Total: 24

**Contestant B (Judge 1 scores):**
- Beauty: 8
- Intelligence: 9
- Talent: 9
- Total: 26

---

## Test 6: Display Rounding ✅

### Test 6.1: Verify Decimal Display

**Steps**:
1. View any report with scores
2. Check score display format

**Expected Result**: All scores shown with exactly 2 decimal places:
- 8.00 (not 8)
- 8.50 (not 8.5)
- 24.80 (not 24.8)

---

## Test 7: Edge Cases ✅

### Test 7.1: Floating Point Weights (99.99%)

**Steps**:
1. Create criteria with weights:
   - Criterion 1: 33.33%
   - Criterion 2: 33.33%
   - Criterion 3: 33.34%
2. Save all

**Expected Result**: ✅ All saved (sum = 100.00%, within 0.01% tolerance)

---

### Test 7.2: Missing Scores

**Steps**:
1. Judge 1 scores Contestant A on Beauty and Intelligence only (skip Talent)
2. View Total Scores report

**Expected Result**: 
- Contestant A shows scores only from submitted criteria
- Missing score NOT counted as zero
- Weighted score based only on submitted scores

---

### Test 7.3: Decimal Score Precision

**Steps**:
1. Enter score: 8.567
2. Submit

**Expected Result**: 
- Score saved as 8.567 (or 8.57 if frontend limits to 0.1)
- Display shows 8.57

---

## Regression Tests ✅

### Test 8.1: Existing Functionality

Verify these still work:

- [ ] Create/Edit/Delete Contestants
- [ ] Create/Edit/Delete Judges
- [ ] Regenerate Judge Access Keys
- [ ] Create/Edit/Delete Rounds
- [ ] Judge Login with Access Key
- [ ] Judge can view contestants and criteria
- [ ] Print reports

**Expected**: All existing features work unchanged

---

## Summary Checklist

After running all tests, verify:

- [x] Weight validation prevents invalid sums
- [x] Score range validation enforced on backend
- [x] Duplicate scores automatically updated
- [x] Audit logs created for all score changes
- [x] Calculations are correct and accurate
- [x] Display shows consistent 2-decimal formatting
- [x] No existing functionality broken

---

## Troubleshooting

### Backend Error: "failed to create audit log"

**Solution**: Ensure MongoDB is running and accessible

### Frontend Validation Still Shows Error

**Solution**: This is correct - frontend validates first, then backend validates again for security

### Weights Don't Update

**Solution**: Check that total weight would equal 100% after update

### Audit Logs Not Created

**Solution**: Check that audit service is properly initialized in main.go

---

## Manual Database Checks

### Check Weight Sums
```javascript
db.criteria.aggregate([
  {$group: {
    _id: "$round_id",
    total: {$sum: "$weight"}
  }}
])
```

### Check for Duplicate Scores
```javascript
db.scores.aggregate([
  {$group: {
    _id: {
      contestant: "$contestant_id",
      judge: "$judge_id",
      criteria: "$criteria_id"
    },
    count: {$sum: 1}
  }},
  {$match: {count: {$gt: 1}}}
])
```

Expected: No results (no duplicates)

### View Recent Audit Logs
```javascript
db.audit_logs.find().sort({timestamp: -1}).limit(10).pretty()
```

---

## Test Complete ✅

If all tests pass, the system is ready for production use with:
- Validated accurate calculations
- Data integrity safeguards
- Full audit trail
- Robust error handling
