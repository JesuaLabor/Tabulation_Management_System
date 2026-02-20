#!/bin/bash

API_URL="http://localhost:8081/api"
ADMIN_KEY="admin-secret-key"

echo "Testing Round Weight Update..."

# 1. Create a Round
ROUND_RESP=$(curl -s -X POST "$API_URL/admin/rounds" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Weight Update Test", "status": "Upcoming", "weight": 0}')
ROUND_ID=$(echo $ROUND_RESP | jq -r '.id')
echo "Created Round ID: $ROUND_ID"

# 2. Update Weight
echo "Updating weight to 75.5..."
UPDATE_RESP=$(curl -s -X PUT "$API_URL/admin/rounds/$ROUND_ID" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Weight Update Test\", \"weight\": 75.5, \"status\": \"Upcoming\"}")

# 3. Verify
GET_RESP=$(curl -s -X GET "$API_URL/admin/rounds/$ROUND_ID" -H "Authorization: Bearer $ADMIN_KEY")
WEIGHT=$(echo $GET_RESP | jq -r '.weight')

echo "New Weight: $WEIGHT"

if [ "$WEIGHT" == "75.5" ]; then
    echo "SUCCESS: Weight updated correctly via API"
else
    echo "FAILURE: Expected 75.5, got $WEIGHT"
    exit 1
fi
