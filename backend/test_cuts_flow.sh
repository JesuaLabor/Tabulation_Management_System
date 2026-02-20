#!/bin/bash

# Configuration
API_PORT=8085
API_URL="http://localhost:$API_PORT/api"
ADMIN_KEY="admin-secret-key"
MONGO_URI="mongodb://localhost:27017"
DB_NAME="pageant_tabulation_test_cut"

# Start Backend in background
echo "Starting backend server on port $API_PORT..."
PORT=$API_PORT MONGO_URI=$MONGO_URI DB_NAME=$DB_NAME ADMIN_KEY=$ADMIN_KEY go run ./cmd/api > backend_test.log 2>&1 &
BACKEND_PID=$!
echo "Backend started with PID $BACKEND_PID"

# Wait for server to be ready
echo "Waiting for server to be ready..."
for i in {1..30}; do
    if curl -s "http://localhost:$API_PORT/health" | grep "ok" > /dev/null; then
        echo "Server is ready!"
        break
    fi
    sleep 1
done

# Check if server started
if ! curl -s "http://localhost:$API_PORT/health" | grep "ok" > /dev/null; then
    echo "Server failed to start. Check backend_test.log:"
    cat backend_test.log
    kill $BACKEND_PID 2>/dev/null
    exit 1
fi

echo "==========================================="
echo "TESTING CUTS & ROUND LINKING"
echo "==========================================="

# 1. Create a Cut
echo "1. Creating Cut 'Top 5'..."
CUT_PAYLOAD='{"name": "Top 5", "description": "Top 5 Finalists", "count": 5}'
CUT_RESP=$(curl -s -X POST "$API_URL/admin/cuts" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "$CUT_PAYLOAD")
CUT_ID=$(echo $CUT_RESP | jq -r '.id')
echo "   -> Created Cut ID: $CUT_ID"

if [ "$CUT_ID" == "null" ] || [ -z "$CUT_ID" ]; then
    echo "   [FAIL] Failed to create cut"
    cat backend_test.log
    kill $BACKEND_PID
    exit 1
fi

# 2. Create a Round linked to the Cut
echo "2. Creating Round 'Final Round' linked to Cut..."
ROUND_PAYLOAD="{\"name\": \"Final Round\", \"status\": \"Upcoming\", \"order\": 1, \"cut_id\": \"$CUT_ID\"}"
ROUND_RESP=$(curl -s -X POST "$API_URL/admin/rounds" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "$ROUND_PAYLOAD")
ROUND_ID=$(echo $ROUND_RESP | jq -r '.id')
echo "   -> Created Round ID: $ROUND_ID"

if [ "$ROUND_ID" == "null" ] || [ -z "$ROUND_ID" ]; then
    echo "   [FAIL] Failed to create round"
    kill $BACKEND_PID
    exit 1
fi

# 3. Verify the Link
echo "3. Verifying the Round-Cut Link..."
FETCHED_ROUND=$(curl -s -X GET "$API_URL/admin/rounds/$ROUND_ID" \
  -H "Authorization: Bearer $ADMIN_KEY")
FETCHED_CUT_ID=$(echo $FETCHED_ROUND | jq -r '.cut_id')
echo "   -> Fetched Round Cut ID: $FETCHED_CUT_ID"

if [ "$FETCHED_CUT_ID" == "$CUT_ID" ]; then
    echo "   [PASS] SUCCESS! The Round is correctly linked to the Cut."
else
    echo "   [FAIL] ERROR! The Round Cut ID ($FETCHED_CUT_ID) does not match the created Cut ID ($CUT_ID)."
    kill $BACKEND_PID
    exit 1
fi

# Cleanup
echo "Cleaning up..."
kill $BACKEND_PID
echo "Test Complete."3