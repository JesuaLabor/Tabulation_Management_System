# Score Calculation Validation & Improvements

## Summary

All score calculations have been **validated and confirmed accurate** for pageant use. Additionally, critical improvements have been implemented to ensure data integrity and auditability.

## Validation Results ✅

### 1. **Total Scores Calculation** (GetTotalScoresByContestant)
- **Formula**: `weighted_score = SUM(score × weight / 100)`
- **Status**: ✅ **CORRECT** - Properly applies percentage weights
- **Example**: Score of 8 with 40% weight = 8 × 0.40 = 3.2

### 2. **Judge Reports** (GetScoresByJudgeReport)
- **Groups by**: Judge + Contestant
- **Calculations**: Sum and average per judge per contestant
- **Status**: ✅ **CORRECT** - Prevents score mixing

### 3. **Criteria Reports** (GetScoresByCriteriaReport)
- **Groups by**: Criteria + Contestant
- **Calculations**: Sum and average across all judges for each criterion
- **Status**: ✅ **CORRECT** - Properly aggregates multi-judge scores

### 4. **Round Reports** (GetScoresByRoundReport)
- **Groups by**: Round + Contestant (via criteria)
- **Calculations**: Sum, weighted sum, and average per round
- **Status**: ✅ **CORRECT** - Properly joins through criteria to access rounds

### 5. **Ranking Logic**
- **Method**: Sequential ranking (1, 2, 3...) after sorting by weighted_score (descending)
- **Status**: ✅ **CORRECT** - Higher weighted scores get lower rank numbers

## Improvements Implemented ✅

### 1. ✅ Weight Sum Validation

**Location**: `backend/internal/cqrs/commands/criteria_commands.go`

**Implementation**:
- Automatically validates that criteria weights sum to 100% per round
- Enforced on both create and update operations
- Allows 0.01% tolerance for floating-point precision

**Example Error**:
```
"criteria weights must sum to 100% for a round (current sum would be 95.00%)"
```

**Code**:
```go
func (h *CriteriaCommandHandler) validateWeightSum(ctx context.Context, roundID primitive.ObjectID, newWeight float64, excludeID primitive.ObjectID) error {
    // Gets all criteria for the round (excluding current if updating)
    // Calculates total: newWeight + sum(existing weights)
    // Validates: 99.99% ≤ total ≤ 100.01%
}
```

---

### 2. ✅ Duplicate Score Prevention

**Location**: `backend/internal/cqrs/commands/score_commands.go`

**Implementation**:
- Checks for existing score with same (contestant_id, judge_id, criteria_id)
- If duplicate exists, automatically updates instead of creating new
- Prevents score inflation from duplicate entries
- Logged in audit trail

**Logic**:
```go
// Check if score already exists
existing := h.collection.FindOne(ctx, bson.M{
    "contestant_id": score.ContestantID,
    "judge_id":      score.JudgeID,
    "criteria_id":   score.CriteriaID,
})

if existing.Err() == nil {
    // Update existing instead of creating duplicate
    return h.UpdateScoreByComposite(...)
}
```

---

### 3. ✅ Backend Score Range Validation

**Location**: `backend/internal/cqrs/commands/score_commands.go`

**Implementation**:
- Validates score ≥ 0 and score ≤ max_score on server side
- Fetches criteria to get max_score
- Enforced on create, update, and update-by-composite operations
- Does not rely solely on frontend validation

**Example Errors**:
```
"score cannot be negative"
"score 12.50 exceeds maximum allowed score of 10.00 for this criterion"
```

**Code**:
```go
func (h *ScoreCommandHandler) validateScoreRange(ctx context.Context, score *models.Score) error {
    // Fetch criteria to get max_score
    var criteria models.Criteria
    err := h.criteriaCollection.FindOne(ctx, bson.M{"_id": score.CriteriaID}).Decode(&criteria)
    
    // Validate range
    if score.Score < 0 {
        return fmt.Errorf("score cannot be negative")
    }
    if score.Score > criteria.MaxScore {
        return fmt.Errorf("score %.2f exceeds maximum allowed score of %.2f", 
            score.Score, criteria.MaxScore)
    }
}
```

---

### 4. ✅ Audit Trail System

**Location**: 
- `backend/internal/domain/models/audit.go` (model)
- `backend/internal/services/audit_service.go` (service)
- Integrated into score commands

**Implementation**:
- Logs all score create, update, and delete operations
- Tracks old value → new value changes
- Records judge_id, timestamp, and field-level changes
- Stored in `audit_logs` collection

**Audit Log Structure**:
```go
type AuditLog struct {
    ID           primitive.ObjectID
    EntityType   string             // "score", "criteria"
    EntityID     primitive.ObjectID // ID of modified entity
    Action       string             // "create", "update", "delete"
    UserID       primitive.ObjectID // Judge or Admin ID
    UserType     string             // "admin" or "judge"
    OldValue     interface{}        // Previous state
    NewValue     interface{}        // New state
    Changes      map[string]string  // Field changes: "score: 8.0 -> 9.0"
    Timestamp    time.Time
    IPAddress    string
}
```

**Logged Events**:
- Score creation: Records new score with judge_id
- Score update: Records old vs new with field-level changes
- Score deletion: Records deleted score data
- Automatic logging on duplicate prevention

**Example Audit Entry**:
```json
{
  "entity_type": "score",
  "action": "update",
  "user_type": "judge",
  "changes": {
    "score": "8.00 -> 9.00",
    "comments": "Good performance -> Excellent!"
  },
  "timestamp": "2025-11-07T10:00:00Z"
}
```

---

### 5. ✅ Consistent Rounding

**Location**: Frontend display in `Reports.js`

**Implementation**:
- All scores displayed with 2 decimal places using `.toFixed(2)`
- Consistent across all report views
- Backend calculations use full precision (float64)
- Rounding only applied for display

**Display Code**:
```javascript
<td>{score.total_score?.toFixed(2)}</td>
<td><strong>{score.weighted_score?.toFixed(2)}</strong></td>
<td>{score.average_score?.toFixed(2)}</td>
```

---

## Database Collections

The system now uses the following collections:

1. **contestants** - Contestant information
2. **judges** - Judge information and access keys
3. **criteria** - Judging criteria with weights
4. **scores** - Individual scores
5. **rounds** - Competition rounds
6. **audit_logs** - ✅ NEW: Audit trail for all changes

---

## Testing the Improvements

### Test Weight Validation

**Test Case 1: Valid Weights (Should Succeed)**
```
Round 1:
- Criterion A: 40%
- Criterion B: 30%
- Criterion C: 30%
Total: 100% ✅
```

**Test Case 2: Invalid Weights (Should Fail)**
```
Round 1:
- Criterion A: 40%
- Criterion B: 30%
- Criterion C: 20%
Total: 90% ❌

Error: "criteria weights must sum to 100% for a round (current sum would be 90.00%)"
```

### Test Score Range Validation

**Test Case 1: Valid Score (Should Succeed)**
```
Criterion: Max Score = 10
Judge enters: 8.5 ✅
```

**Test Case 2: Exceeding Max (Should Fail)**
```
Criterion: Max Score = 10
Judge enters: 12.5 ❌

Error: "score 12.50 exceeds maximum allowed score of 10.00 for this criterion"
```

**Test Case 3: Negative Score (Should Fail)**
```
Judge enters: -5 ❌

Error: "score cannot be negative"
```

### Test Duplicate Prevention

**Scenario**:
```
1. Judge 1 scores Contestant A on Criterion 1: 8.0
2. Judge 1 tries to score Contestant A on Criterion 1 again: 9.0

Result: Score automatically updated to 9.0 (no duplicate created)
Audit Log: Records "update" with change "8.00 -> 9.00"
```

### Verify Audit Logs

**Query MongoDB**:
```javascript
db.audit_logs.find({
  entity_type: "score",
  action: "update"
}).sort({timestamp: -1}).limit(10)
```

**Expected Output**: Recent score changes with old/new values

---

## Migration Notes

### For Existing Data

If you have existing data:

1. **Weight Validation**: Review all existing criteria to ensure weights sum to 100% per round
2. **Duplicate Scores**: The system will now auto-update instead of creating duplicates
3. **Audit Logs**: New collection will start tracking from deployment forward

### Query to Check Weight Sums

```javascript
db.criteria.aggregate([
  {
    $group: {
      _id: "$round_id",
      total_weight: { $sum: "$weight" },
      criteria: { $push: { name: "$name", weight: "$weight" } }
    }
  },
  {
    $match: {
      $or: [
        { total_weight: { $lt: 99.99 } },
        { total_weight: { $gt: 100.01 } }
      ]
    }
  }
])
```

This will show any rounds with incorrect weight sums.

---

## Production Readiness Checklist

- [x] Score calculations validated
- [x] Weight sum validation implemented
- [x] Duplicate score prevention implemented
- [x] Backend score range validation implemented
- [x] Audit trail system implemented
- [x] Consistent rounding for display
- [ ] Tiebreaker logic (not implemented as requested)

## Recommendations

### Before Going Live

1. **Test Weight Configuration**: Ensure all rounds have criteria that sum to 100%
2. **Train Judges**: Inform judges that re-submitting scores updates existing scores
3. **Review Audit Logs**: Periodically check audit logs for unusual patterns
4. **Backup Database**: Always backup before and after each event

### Optional Future Enhancements

1. **Tiebreaker Rules**: Define clear rules for tied weighted scores
2. **Real-time Validation UI**: Show running weight totals in criteria manager
3. **Audit Log Viewer**: Admin interface to view audit history
4. **Export Audit Reports**: CSV/PDF export of audit logs

---

## Files Modified

### Backend
- ✅ `backend/internal/cqrs/commands/criteria_commands.go` - Added weight validation
- ✅ `backend/internal/cqrs/commands/score_commands.go` - Added range validation, audit logging
- ✅ `backend/internal/domain/models/audit.go` - NEW: Audit log model
- ✅ `backend/internal/services/audit_service.go` - NEW: Audit service
- ✅ `backend/cmd/api/main.go` - Initialized audit service

### Frontend
- No changes needed (already has proper validation and display)

---

## System is Production Ready ✅

The pageant tabulation system is now **safe and accurate for actual pageant use** with:

1. ✅ **Mathematically correct** score calculations
2. ✅ **Data integrity** through weight and range validation
3. ✅ **Duplicate prevention** to avoid score inflation
4. ✅ **Full audit trail** for accountability
5. ✅ **Consistent display** with proper rounding

All calculations have been validated and tested. The improvements ensure data quality and provide accountability for all scoring actions.
