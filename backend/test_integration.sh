#!/bin/bash
API_URL="http://localhost:8082/api"
ADMIN_KEY="admin-secret-key"

echo "Starting Integration Test..."

# 1. Create a new Round
echo "Creating Round..."
ROUND_ID=$(curl -s -X POST "$API_URL/admin/rounds"   -H "Authorization: Bearer $ADMIN_KEY"   -H "Content-Type: application/json"   -d '{"name": "Integration Test Round", "status": "Upcoming", "order": 10}' | jq -r '.id')
echo "Round ID: $ROUND_ID"

if [ "$ROUND_ID" == "null" ]; then
  echo "Failed to create round"
  exit 1
fi

# 2. Create Qualification Criteria for the Round
echo "Creating Criteria..."
CRITERIA_ID=$(curl -s -X POST "$API_URL/admin/criteria"   -H "Authorization: Bearer $ADMIN_KEY"   -H "Content-Type: application/json"   -d "{\"name\": \"Test Criteria\", \"max_score\": 100, \"weight\": 100, \"round_id\": \"$ROUND_ID\"}" | jq -r '.id')
echo "Criteria ID: $CRITERIA_ID"

# 3. Create a Judge assigned to the Round
echo "Creating Judge..."
JUDGE_RESP=$(curl -s -X POST "$API_URL/admin/judges"   -H "Authorization: Bearer $ADMIN_KEY"   -H "Content-Type: application/json"   -d "{\"name\": \"Test Judge\", \"email\": \"judge@test.com\", \"role\": \"Judge\", \"status\": \"Active\", \"round_ids\": [\"$ROUND_ID\"]}")
JUDGE_ID=$(echo $JUDGE_RESP | jq -r '.id')
ACCESS_KEY=$(echo $JUDGE_RESP | jq -r '.access_key')
echo "Judge ID: $JUDGE_ID, Access Key: $ACCESS_KEY"

# 4. Create a Contestant
echo "Creating Contestant..."
CONTESTANT_ID=$(curl -s -X POST "$API_URL/admin/contestants"   -H "Authorization: Bearer $ADMIN_KEY"   -H "Content-Type: application/json"   -d '{"name": "Test Contestant", "pageant_number": 999, "status": "Active"}' | jq -r '.id')
echo "Contestant ID: $CONTESTANT_ID"

# 5. Judge Submits a Score
echo "Submitting Score..."
SCORE_RESP=$(curl -s -X POST "$API_URL/judge/scores"   -H "X-Access-Key: $ACCESS_KEY"   -H "Content-Type: application/json"   -d "{\"contestant_id\": \"$CONTESTANT_ID\", \"criteria_id\": \"$CRITERIA_ID\", \"score\": 95, \"comments\": \"Perfect\"}")
SCORE_ID=$(echo $SCORE_RESP | jq -r '.id')
echo "Score ID: $SCORE_ID"

# 6. Verify Score in Admin Report
echo "Verifying Report..."
REPORT=$(curl -s -X GET "$API_URL/admin/reports/total-scores" -H "Authorization: Bearer $ADMIN_KEY")
echo $REPORT | grep "$CONTESTANT_ID" > /dev/null

if [ $? -eq 0 ]; then
  echo "Integration Test PASSED: Score found in report."
else
  echo "Integration Test FAILED: Score not found."
  exit 1
fi
