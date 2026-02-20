#!/bin/bash

# Configuration
API_URL="http://localhost:8081/api" # Try 8081 first (local), then 8080 (docker)
ADMIN_KEY="admin-secret-key"

echo "Checking API connectivity..."
if curl -s "http://localhost:8081/health" | grep "ok" > /dev/null; then
    echo "Connected to API at http://localhost:8081"
    API_URL="http://localhost:8081/api"
else
    if curl -s "http://localhost:8080/health" | grep "ok" > /dev/null; then
        echo "Connected to API at http://localhost:8080"
        API_URL="http://localhost:8080/api"
    else
        echo "Could not connect to API at 8081 or 8080. Is the backend running?"
        exit 1
    fi
fi

echo "==========================================="
echo "VERIFYING ROUND-CUT LINKING"
echo "==========================================="

# 1. Fetch Request to find "Test1" round
echo "Fetching all rounds..."
ROUNDS=$(curl -s -X GET "$API_URL/admin/rounds" -H "Authorization: Bearer $ADMIN_KEY")

# Check if we can find "Test1"
ROUND_ID=$(echo $ROUNDS | jq -r '.[] | select(.name == "Test1") | .id')
ROUND_CUT_ID=$(echo $ROUNDS | jq -r '.[] | select(.name == "Test1") | .cut_id')

if [ -z "$ROUND_ID" ]; then
    echo "Round 'Test1' not found. creating it for testing..."
    # Create Test1 round
    CREATE_RESP=$(curl -s -X POST "$API_URL/admin/rounds" \
      -H "Authorization: Bearer $ADMIN_KEY" \
      -H "Content-Type: application/json" \
      -d '{"name": "Test1", "status": "Upcoming", "order": 99}')
    ROUND_ID=$(echo $CREATE_RESP | jq -r '.id')
    echo "Created 'Test1' with ID: $ROUND_ID"
else
    echo "Found Round 'Test1' (ID: $ROUND_ID)"
    echo "Current Cut ID: $ROUND_CUT_ID"
fi

# 2. Get a Cut to link to (or create one)
echo "Fetching cuts..."
CUTS=$(curl -s -X GET "$API_URL/admin/cuts" -H "Authorization: Bearer $ADMIN_KEY")
CUT_ID=$(echo $CUTS | jq -r '.[0].id') # Get first cut

if [ "$CUT_ID" == "null" ] || [ -z "$CUT_ID" ]; then
    echo "No cuts found. Creating 'Test Cut'..."
    CUT_RESP=$(curl -s -X POST "$API_URL/admin/cuts" \
      -H "Authorization: Bearer $ADMIN_KEY" \
      -H "Content-Type: application/json" \
      -d '{"name": "Test Cut", "count": 5}')
    CUT_ID=$(echo $CUT_RESP | jq -r '.id')
    echo "Created 'Test Cut' with ID: $CUT_ID"
else
    CUT_NAME=$(echo $CUTS | jq -r '.[0].name')
    echo "Using existing Cut '$CUT_NAME' (ID: $CUT_ID)"
fi

# 3. LINK THEM
echo "Linking Round 'Test1' to Cut ID $CUT_ID..."
# Fetch current round data first to keep other fields
ROUND_DATA=$(curl -s -X GET "$API_URL/admin/rounds/$ROUND_ID" -H "Authorization: Bearer $ADMIN_KEY")
# construct update payload safely
UPDATE_PAYLOAD=$(echo $ROUND_DATA | jq --arg cut_id "$CUT_ID" '. + {cut_id: $cut_id}')

UPDATE_RESP=$(curl -s -X PUT "$API_URL/admin/rounds/$ROUND_ID" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "$UPDATE_PAYLOAD")

echo "Update response: $UPDATE_RESP"

# 4. VERIFY
echo "Verifying link..."
NEW_ROUND_DATA=$(curl -s -X GET "$API_URL/admin/rounds/$ROUND_ID" -H "Authorization: Bearer $ADMIN_KEY")
NEW_CUT_ID=$(echo $NEW_ROUND_DATA | jq -r '.cut_id')

if [ "$NEW_CUT_ID" == "$CUT_ID" ]; then
    echo "SUCCESS: Round 'Test1' is now linked to Cut ID $CUT_ID"
else
    echo "FAILURE: Round 'Test1' has cut_id='$NEW_CUT_ID', expected '$CUT_ID'"
fi
