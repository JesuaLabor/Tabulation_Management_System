#!/bin/bash

API_URL="http://localhost:8081/api"
ADMIN_KEY="admin-secret-key"

echo "=================================================="
echo "VERIFYING WEIGHTED SCORING FOR CUTS"
echo "=================================================="

# Unique suffix
TS=$(date +%s)

# 1. Create Cut "Finals-$TS"
echo "1. Creating Cut..."
CUT_RESP=$(curl -s -X POST "$API_URL/admin/cuts" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Finals-$TS\", \"count\": 2}")
CUT_ID=$(echo $CUT_RESP | jq -r '.id')
echo "   Cut ID: $CUT_ID"

# 2. Create Round A (60%)
echo "2. Creating Round A (60%)..."
ROUND_A_RESP=$(curl -s -X POST "$API_URL/admin/rounds" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Round A-$TS\", \"status\": \"Upcoming\", \"weight\": 60, \"cut_id\": \"$CUT_ID\"}")
ROUND_A_ID=$(echo $ROUND_A_RESP | jq -r '.id')
echo "   Round A ID: $ROUND_A_ID"

# 3. Create Round B (40%)
echo "3. Creating Round B (40%)..."
ROUND_B_RESP=$(curl -s -X POST "$API_URL/admin/rounds" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Round B-$TS\", \"status\": \"Upcoming\", \"weight\": 40, \"cut_id\": \"$CUT_ID\"}")
ROUND_B_ID=$(echo $ROUND_B_RESP | jq -r '.id')
echo "   Round B ID: $ROUND_B_ID"

# 4. Create Criteria A (100% of Round A)
echo "4. Creating Criteria..."
CRIT_A_RESP=$(curl -s -X POST "$API_URL/admin/criteria" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Crit A\", \"max_score\": 100, \"weight\": 100, \"round_id\": \"$ROUND_A_ID\"}")
CRIT_A_ID=$(echo $CRIT_A_RESP | jq -r '.id')

# 5. Create Criteria B (100% of Round B)
CRIT_B_RESP=$(curl -s -X POST "$API_URL/admin/criteria" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Crit B\", \"max_score\": 100, \"weight\": 100, \"round_id\": \"$ROUND_B_ID\"}")
CRIT_B_ID=$(echo $CRIT_B_RESP | jq -r '.id')
echo "   Criteria Created."

# 6. Create Judge
echo "6. Creating Judge..."
JUDGE_RESP=$(curl -s -X POST "$API_URL/admin/judges" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Judge-$TS\", \"role\": \"Judge\", \"status\": \"Active\", \"round_ids\": [\"$ROUND_A_ID\", \"$ROUND_B_ID\"]}")
JUDGE_ID=$(echo $JUDGE_RESP | jq -r '.id')
ACCESS_KEY=$(echo $JUDGE_RESP | jq -r '.access_key')

# 7. Create Contestant 1 (Winner)
# Round A (60%): 100 -> 60 points
# Round B (40%): 50  -> 20 points
# Total: 80
echo "7. Creating Contestant 1..."
C1_RESP=$(curl -s -X POST "$API_URL/admin/contestants" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Winner-$TS\", \"pageant_number\": 1, \"status\": \"Active\"}")
C1_ID=$(echo $C1_RESP | jq -r '.id')

# Score C1
curl -s -X POST "$API_URL/judge/scores" -H "X-Access-Key: $ACCESS_KEY" -H "Content-Type: application/json" \
  -d "{\"contestant_id\": \"$C1_ID\", \"criteria_id\": \"$CRIT_A_ID\", \"score\": 100}" > /dev/null
curl -s -X POST "$API_URL/judge/scores" -H "X-Access-Key: $ACCESS_KEY" -H "Content-Type: application/json" \
  -d "{\"contestant_id\": \"$C1_ID\", \"criteria_id\": \"$CRIT_B_ID\", \"score\": 50}" > /dev/null

# 8. Create Contestant 2 (Runner Up)
# Round A (60%): 50  -> 30 points
# Round B (40%): 100 -> 40 points
# Total: 70
echo "8. Creating Contestant 2..."
C2_RESP=$(curl -s -X POST "$API_URL/admin/contestants" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"RunnerUp-$TS\", \"pageant_number\": 2, \"status\": \"Active\"}")
C2_ID=$(echo $C2_RESP | jq -r '.id')

# Score C2
curl -s -X POST "$API_URL/judge/scores" -H "X-Access-Key: $ACCESS_KEY" -H "Content-Type: application/json" \
  -d "{\"contestant_id\": \"$C2_ID\", \"criteria_id\": \"$CRIT_A_ID\", \"score\": 50}" > /dev/null
curl -s -X POST "$API_URL/judge/scores" -H "X-Access-Key: $ACCESS_KEY" -H "Content-Type: application/json" \
  -d "{\"contestant_id\": \"$C2_ID\", \"criteria_id\": \"$CRIT_B_ID\", \"score\": 100}" > /dev/null

# 9. Verify Calculation
echo "9. Fetching Cut Report for Cut ID: $CUT_ID..."
REPORT=$(curl -s -X GET "$API_URL/admin/reports/cut-scores?cut_id=$CUT_ID" -H "Authorization: Bearer $ADMIN_KEY")

echo "=================================================="
echo "RESULTS:"
echo "=================================================="

# Extract Weighted Scores
C1_SCORE=$(echo $REPORT | jq -r ".scores[] | select(.contestant_id == \"$C1_ID\") | .weighted_score")
C2_SCORE=$(echo $REPORT | jq -r ".scores[] | select(.contestant_id == \"$C2_ID\") | .weighted_score")

echo "Contestant 1 (Winner) Weighted Score: $C1_SCORE (Expected: 80)"
echo "Contestant 2 (RunnerUp) Weighted Score: $C2_SCORE (Expected: 70)"

# Simple floating point comparison using awk
MATCH_1=$(awk "BEGIN {print ($C1_SCORE == 80) ? \"1\" : \"0\"}")
MATCH_2=$(awk "BEGIN {print ($C2_SCORE == 70) ? \"1\" : \"0\"}")

if [ "$MATCH_1" -eq "1" ] && [ "$MATCH_2" -eq "1" ]; then
  echo "SUCCESS: Weighted calculations are correct."
else
  echo "FAILURE: Scores do not match expected values."
  exit 1
fi
