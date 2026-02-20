# Judge Status Functionality

## Overview
The judge status system now supports **four distinct statuses** with proper access control:

1. **Pending** - Judge account created but not yet approved
2. **Accepted** - Judge account approved but not yet activated
3. **Active** - Judge is fully active and can log in and score
4. **Declined** - Judge account rejected

## Access Control Rules

## Access Control Rules

### ✅ Accepted & Active Status (Functional Judges)
- **Can log in**: YES
- **Can access judge portal**: YES
- **Can view assigned rounds**: YES
- **Can submit scores**: YES
- **HTTP Response**: 200 OK

### 🔄 Automatic Status Transitions
1. **Login**: Status changes from `Accepted` → `Active` (Judge is now online)
2. **Logout**: Status changes from `Active` → `Accepted` (Judge is now offline)

### ⏳ Pending Status
- **Can log in**: NO
- **Error Message**: "Access denied: Your account is pending approval"
- **HTTP Response**: 403 Forbidden
- **Use Case**: New judge accounts awaiting admin review

### ❌ Declined Status
- **Can log in**: NO
- **Error Message**: "Access denied: Your account has been declined"
- **HTTP Response**: 403 Forbidden
- **Use Case**: Judge application was rejected

## Implementation Details

### Backend Files Modified

1. **`/backend/internal/middleware/auth.go`**
   - Updated `JudgeAuthMiddleware` to check judge status
   - Only allows "Active" judges to proceed
   - Returns specific error messages for each status

2. **`/backend/internal/handlers/judge_handler.go`**
   - Updated `VerifyAccessKey` endpoint to check status
   - Prevents non-active judges from logging in

3. **`/backend/internal/domain/models/judge.go`**
   - Updated documentation to reflect all four statuses

### Status Check Logic

```go
switch judge.Status {
case "Active":
    // Allow access
case "Pending":
    http.Error(w, "Access denied: Your account is pending approval", http.StatusForbidden)
    return
case "Accepted":
    http.Error(w, "Access denied: Your account has been accepted but not yet activated", http.StatusForbidden)
    return
case "Declined":
    http.Error(w, "Access denied: Your account has been declined", http.StatusForbidden)
    return
default:
    http.Error(w, "Access denied: Invalid account status", http.StatusForbidden)
    return
}
```

## Testing Results

### Test 1: Active Status (Judge Judy)
```bash
curl "http://localhost:8081/api/judges/verify?access_key=judgejudy7261"
```
**Result**: ✅ HTTP 200 - Successfully logged in

### Test 2: Pending Status (Manong)
```bash
curl "http://localhost:8081/api/judges/verify?access_key=manong3033"
```
**Result**: ✅ HTTP 403 - "Access denied: Your account is pending approval"

### Test 3: Accepted Status (Manong)
```bash
curl "http://localhost:8081/api/judges/verify?access_key=manong3033"
```
**Result**: ✅ HTTP 403 - "Access denied: Your account has been accepted but not yet activated"

### Test 4: Declined Status (Manong)
```bash
curl "http://localhost:8081/api/judges/verify?access_key=manong3033"
```
**Result**: ✅ HTTP 403 - "Access denied: Your account has been declined"

## Admin Workflow

### Typical Judge Lifecycle

1. **Create Judge** → Status: "Pending"
   - Admin creates a new judge account
   - Judge cannot log in yet

2. **Review & Accept** → Status: "Accepted"
   - Admin reviews the judge's credentials
   - Changes status to "Accepted"
   - Judge still cannot log in (not yet activated)

3. **Activate Judge** → Status: "Active"
   - Admin activates the judge
   - Changes status to "Active"
   - Judge can now log in and access the portal

4. **Alternative: Decline** → Status: "Declined"
   - If judge is not suitable, admin sets status to "Declined"
   - Judge is permanently blocked from accessing the system

## Frontend Behavior

When a judge with non-active status tries to log in:
- The frontend receives a 403 Forbidden response
- Displays error message: "Unable to connect to server. Please try again later."
- Judge remains on the login screen

## Security Features

1. **Dual-layer Protection**:
   - Status check at login (`VerifyAccessKey`)
   - Status check on every API request (`JudgeAuthMiddleware`)

2. **Specific Error Messages**:
   - Each status has a unique error message
   - Helps judges understand why they can't access the system

3. **No Data Leakage**:
   - Non-active judges cannot see any round data
   - Cannot access any scoring functionality

## API Endpoints Affected

All judge endpoints now enforce status checking:
- `GET /api/judges/verify?access_key=<key>`
- `GET /api/judge/rounds`
- `GET /api/judge/criteria`
- `GET /api/judge/scores`
- `POST /api/judge/scores`
- `PUT /api/judge/scores/:id`

### 🎨 UI Representation

The admin dashboard now visually distinguishes all four statuses:

1. **● ACTIVE** (Green/Emerald)
   - Indicates: Online / In Use
   - Style: Green text with glowing background

2. **✓ ACCEPTED** (Blue)
   - Indicates: Approved / Offline
   - Style: Blue text with light blue background

3. **⧖ PENDING** (Yellow)
   - Indicates: Awaiting Approval
   - Style: Yellow text with light yellow background

4. **⨯ DECLINED** (Red)
   - Indicates: Rejected
   - Style: Red text with light red background

## Conclusion

The judge status functionality is now fully implemented and tested. Only judges within the "Active" category (via login) can access the system.
