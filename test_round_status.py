import requests
import json
import sys

BASE_URL = "http://localhost:8080/api"
ADMIN_KEY = "admin-secret-key"

def print_result(step, success, message=""):
    symbol = "✅" if success else "❌"
    print(f"{symbol} {step}: {message}")
    if not success:
        sys.exit(1)

def main():
    # 1. Check Health
    try:
        resp = requests.get(f"http://localhost:8080/health")
        if resp.status_code == 200:
            print_result("Health Check", True, "Backend is up")
        else:
            print_result("Health Check", False, f"Status {resp.status_code}")
    except Exception as e:
        print_result("Health Check", False, f"Connection failed: {e}")

    # 2. Get Judge Key
    headers = {"Authorization": f"Bearer {ADMIN_KEY}"}
    try:
        resp = requests.get(f"{BASE_URL}/admin/judges", headers=headers)
        judges = resp.json()
        if not judges:
            new_judge = {"name": "Test Judge", "username": "testjudge", "pin": "1234"}
            resp = requests.post(f"{BASE_URL}/admin/judges", headers=headers, json=new_judge)
            judge = resp.json()
        else:
            judge = judges[0]
            
        access_key = judge['access_key']
        judge_id = judge['id']
        print(f"   Using Access Key: {access_key}")
    except Exception as e:
        print_result("Get Judge", False, f"Failed: {e}")

    # 3. Setup Rounds
    round_ids = {}
    try:
        for status in ["Upcoming", "Live", "Completed"]:
            round_data = {
                "name": f"Test {status} Round",
                "description": "Testing visibility",
                "order": 1,
                "weight": 1.0,
                "status": status,
                "qualification": "All"
            }
            resp = requests.post(f"{BASE_URL}/admin/rounds", headers=headers, json=round_data)
            if resp.status_code == 201:
                round_ids[status] = resp.json()['id']
                print_result(f"Create {status} Round", True, f"ID: {round_ids[status]}")
            else:
                 print_result(f"Create {status} Round", False, f"Code {resp.status_code} - {resp.text}")

        # Create a criteria for Completed round to test scoring
        crit_data = {
            "name": "Test Criteria",
            "description": "desc",
            "max_score": 10,
            "weight": 100,
            "round_id": round_ids["Completed"]
        }
        resp = requests.post(f"{BASE_URL}/admin/criteria", headers=headers, json=crit_data)
        criteria_id = resp.json()['id']
            
    except Exception as e:
        print_result("Setup Rounds", False, f"Failed: {e}")

    # 4. Verify Admin View
    try:
        resp = requests.get(f"{BASE_URL}/admin/rounds", headers=headers)
        rounds = resp.json()
        
        visible = {r['id'] for r in rounds}
        if all(rid in visible for rid in round_ids.values()):
            print_result("Admin View", True, "Admin sees all rounds")
        else:
            print_result("Admin View", False, f"Admin missing rounds")
            
    except Exception as e:
        print_result("Admin View", False, f"Failed: {e}")

    # 5. Verify Judge View
    try:
        resp = requests.get(f"{BASE_URL}/judge/rounds?access_key={access_key}")
        rounds = resp.json()
        visible = {r['id'] for r in rounds}
        
        # Live and Completed should be visible
        if round_ids["Live"] in visible and round_ids["Completed"] in visible:
             print_result("Judge View (Visible)", True, "Judge sees Live and Completed rounds")
        else:
             print_result("Judge View (Visible)", False, f"Judge missing Live or Completed. Visible: {visible}")

        # Upcoming should NOT be visible
        if round_ids["Upcoming"] not in visible:
             print_result("Judge View (Hidden)", True, "Judge does NOT see Upcoming round")
        else:
             print_result("Judge View (Hidden)", False, "Judge SAW Upcoming round (FAIL)")
            
    except Exception as e:
        print_result("Judge View", False, f"Failed: {e}")

    # 6. Verify Score Submission on Completed Round
    try:
        # Need a contestant first
        resp = requests.get(f"{BASE_URL}/judge/contestants?access_key={access_key}")
        contestants = resp.json()
        if not contestants:
            print_result("Score Test", False, "No contestants found for testing")
        else:
            contestant_id = contestants[0]['id']
            score_payload = {
                "contestant_id": contestant_id,
                "criteria_id": criteria_id,
                "score": 5.0,
                "comments": "Test"
            }
            
            resp = requests.post(f"{BASE_URL}/judge/scores?access_key={access_key}", json=score_payload)
            if resp.status_code == 500 and "completed round" in resp.text.lower():
                 print_result("Score Block", True, "Correctly blocked scoring on completed round")
            else:
                 print_result("Score Block", False, f"Unexpected response: {resp.status_code} - {resp.text}")

    except Exception as e:
        print_result("Score Test", False, f"Failed: {e}")

    # Cleanup
    for ridd in round_ids.values():
        requests.delete(f"{BASE_URL}/admin/rounds/{ridd}", headers=headers)


if __name__ == "__main__":
    main()
