import requests

BASE_URL = "http://localhost:8080/api"
ADMIN_KEY = "admin-secret-key"

def main():
    try:
        resp = requests.get(f"{BASE_URL}/admin/rounds", headers={"Authorization": f"Bearer {ADMIN_KEY}"})
        rounds = resp.json()
        
        for r in rounds:
            if r['name'].startswith("Lifecycle"):
                print(f"Deleting {r['name']} ({r['id']})...")
                requests.delete(f"{BASE_URL}/admin/rounds/{r['id']}", headers={"Authorization": f"Bearer {ADMIN_KEY}"})
                
    except Exception as e:
        print(f"Cleanup failed: {e}")

if __name__ == "__main__":
    main()
