package middleware

import (
	"testing"
)

func TestIssueAndValidateAdminToken(t *testing.T) {
	secret := "test-secret-key"
	token, err := IssueAdminToken(secret)
	if err != nil {
		t.Fatalf("IssueAdminToken error: %v", err)
	}
	if token == "" {
		t.Fatal("expected non-empty token")
	}

	claims, err := ValidateAdminToken(token, secret)
	if err != nil {
		t.Fatalf("ValidateAdminToken error: %v", err)
	}
	if claims.Role != "admin" {
		t.Errorf("expected role admin, got %s", claims.Role)
	}
}

func TestValidateAdminToken_WrongSecret(t *testing.T) {
	token, _ := IssueAdminToken("secret-a")
	_, err := ValidateAdminToken(token, "secret-b")
	if err == nil {
		t.Fatal("expected error for wrong secret, got nil")
	}
}

func TestValidateAdminToken_BadFormat(t *testing.T) {
	_, err := ValidateAdminToken("not.a.valid.jwt.thing", "any-secret")
	if err == nil {
		t.Fatal("expected error for bad format, got nil")
	}
}

func TestValidateAdminToken_TamperedPayload(t *testing.T) {
	token, _ := IssueAdminToken("my-secret")
	// Tamper the payload section (index 1)
	parts := splitDots(token)
	if len(parts) != 3 {
		t.Fatal("expected 3 parts")
	}
	tampered := parts[0] + ".dGFtcGVyZWQ." + parts[2]
	_, err := ValidateAdminToken(tampered, "my-secret")
	if err == nil {
		t.Fatal("expected error for tampered payload, got nil")
	}
}

func splitDots(s string) []string {
	var parts []string
	start := 0
	for i := 0; i < len(s); i++ {
		if s[i] == '.' {
			parts = append(parts, s[start:i])
			start = i + 1
		}
	}
	parts = append(parts, s[start:])
	return parts
}
