package middleware

import (
	"testing"
)

func TestValidateContestant(t *testing.T) {
	if err := ValidateContestant("Alice", 1); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
	if err := ValidateContestant("", 1); err == nil {
		t.Error("expected error for empty name")
	}
	if err := ValidateContestant("Alice", 0); err == nil {
		t.Error("expected error for zero pageant number")
	}
	if err := ValidateContestant("Alice", -5); err == nil {
		t.Error("expected error for negative pageant number")
	}
}

func TestValidateJudge(t *testing.T) {
	if err := ValidateJudge("Bob"); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
	if err := ValidateJudge(""); err == nil {
		t.Error("expected error for empty name")
	}
	if err := ValidateJudge("   "); err == nil {
		t.Error("expected error for whitespace-only name")
	}
}

func TestValidateCriteria(t *testing.T) {
	if err := ValidateCriteria("Talent", 100, 50); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
	if err := ValidateCriteria("", 100, 50); err == nil {
		t.Error("expected error for empty name")
	}
	if err := ValidateCriteria("Talent", 0, 50); err == nil {
		t.Error("expected error for zero max score")
	}
	if err := ValidateCriteria("Talent", 100, 0); err == nil {
		t.Error("expected error for zero weight")
	}
	if err := ValidateCriteria("Talent", 100, 101); err == nil {
		t.Error("expected error for weight > 100")
	}
}

func TestValidateRound(t *testing.T) {
	if err := ValidateRound("Prelims", 40); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
	if err := ValidateRound("", 40); err == nil {
		t.Error("expected error for empty name")
	}
	if err := ValidateRound("Prelims", -1); err == nil {
		t.Error("expected error for negative weight")
	}
	if err := ValidateRound("Prelims", 101); err == nil {
		t.Error("expected error for weight > 100")
	}
}
