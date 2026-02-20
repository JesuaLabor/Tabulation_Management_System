#!/bin/bash

# Configuration
# Configuration
API_URL="${API_URL:-http://localhost:8081/api}"
ADMIN_KEY="admin-secret-key"

# Ensure jq is installed
if ! command -v jq &> /dev/null; then
    echo "jq is required but not installed."
    exit 1
fi

echo "Checking API connectivity..."
if curl -s "http://localhost:8081/health" | grep "ok" > /dev/null; then
    echo "Connected to API at http://localhost:8081"
else
    if curl -s "http://localhost:8080/health" | grep "ok" > /dev/null; then
        echo "Connected to API at http://localhost:8080"
        API_URL="http://localhost:8080/api"
    else
        echo "Could not connect to API. Please ensure the backend is running."
        exit 1
    fi
fi

echo "==========================================="
echo "TESTING ROUND WEIGHT IN REPORT"
echo "==========================================="

# 1. Create a Unique Round with Weight
ROUND_NAME="WeightTest_$(date +%s)"
echo "Creating Round '$ROUND_NAME' with weight 50.5..."
ROUND_RESP=$(curl -s -X POST "$API_URL/admin/rounds" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"$ROUND_NAME\", \"status\": \"Upcoming\", \"order\": 10, \"weight\": 50.5}")
ROUND_ID=$(echo $ROUND_RESP | jq -r '.id')
echo "Round ID: $ROUND_ID"

if [ "$ROUND_ID" == "null" ]; then
  echo "Failed to create round"
  echo "Response: $ROUND_RESP"
  exit 1
fi

# 2. Create Criteria
echo "Creating Criteria..."
CRITERIA_RESP=$(curl -s -X POST "$API_URL/admin/criteria" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Test Criteria\", \"max_score\": 100, \"weight\": 100, \"round_id\": \"$ROUND_ID\"}")
CRITERIA_ID=$(echo $CRITERIA_RESP | jq -r '.id')
echo "Criteria ID: $CRITERIA_ID"

# 3. Create Contestant
echo "Creating Contestant..."
CONTESTANT_RESP=$(curl -s -X POST "$API_URL/admin/contestants" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Test Contestant_$ROUND_NAME\", \"pageant_number\": 101, \"status\": \"Active\"}")
CONTESTANT_ID=$(echo $CONTESTANT_RESP | jq -r '.id')
echo "Contestant ID: $CONTESTANT_ID"

# 4. Create Judge
echo "Creating Judge..."
JUDGE_RESP=$(curl -s -X POST "$API_URL/admin/judges" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Test Judge_$ROUND_NAME\", \"email\": \"judge_$ROUND_NAME@test.com\", \"role\": \"Judge\", \"status\": \"Active\", \"round_ids\": [\"$ROUND_ID\"]}")
JUDGE_ID=$(echo $JUDGE_RESP | jq -r '.id')
ACCESS_KEY=$(echo $JUDGE_RESP | jq -r '.access_key')
echo "Judge ID: $JUDGE_ID"

# 5. Submit Score
echo "Submitting Score..."
SCORE_RESP=$(curl -s -X POST "$API_URL/judge/scores" \
  -H "X-Access-Key: $ACCESS_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"contestant_id\": \"$CONTESTANT_ID\", \"criteria_id\": \"$CRITERIA_ID\", \"score\": 90, \"comments\": \"Good job\"}")
SCORE_ID=$(echo $SCORE_RESP | jq -r '.id')
echo "Score ID: $SCORE_ID"

# 6. Verify Report
echo "Fetching Round Report..."
REPORT_RESP=$(curl -s -X GET "$API_URL/admin/reports/round-scores?round_id=$ROUND_ID" \
  -H "Authorization: Bearer $ADMIN_KEY")

# Check if round_weight is present and correct in the FIRST score result
ROUND_WEIGHT=$(echo $REPORT_RESP | jq -r '.scores[0].round_weight')

echo "Retrieved Round Weight: $ROUND_WEIGHT"

if [ "$ROUND_WEIGHT" == "50.5" ]; then
    echo "SUCCESS: Round weight is correctly returned as 50.5"
else
    echo "FAILURE: Expected round weight 50.5, got '$ROUND_WEIGHT'"
    echo "Full Report: $REPORT_RESP"
    exit 1
fi
