package middleware

import (
	"fmt"
	"strings"
)

func ValidateContestant(name string, pageantNumber int) error {
	if strings.TrimSpace(name) == "" {
		return fmt.Errorf("contestant name is required")
	}
	if pageantNumber <= 0 {
		return fmt.Errorf("pageant number must be a positive integer")
	}
	return nil
}

func ValidateJudge(name string) error {
	if strings.TrimSpace(name) == "" {
		return fmt.Errorf("judge name is required")
	}
	return nil
}

func ValidateCriteria(name string, maxScore, weight float64) error {
	if strings.TrimSpace(name) == "" {
		return fmt.Errorf("criteria name is required")
	}
	if maxScore <= 0 {
		return fmt.Errorf("max score must be greater than zero")
	}
	if weight <= 0 || weight > 100 {
		return fmt.Errorf("weight must be between 0 and 100")
	}
	return nil
}

func ValidateRound(name string, weight float64) error {
	if strings.TrimSpace(name) == "" {
		return fmt.Errorf("round name is required")
	}
	if weight < 0 || weight > 100 {
		return fmt.Errorf("round weight must be between 0 and 100")
	}
	return nil
}
