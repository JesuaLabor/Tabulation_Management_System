package commands

import (
	"testing"
)

func TestScoreRangeValidation(t *testing.T) {
	cases := []struct {
		score    float64
		maxScore float64
		wantErr  bool
	}{
		{0, 100, false},
		{50, 100, false},
		{100, 100, false},
		{-1, 100, true},
		{101, 100, true},
	}

	for _, c := range cases {
		gotErr := validateScoreRange(c.score, c.maxScore)
		if (gotErr != nil) != c.wantErr {
			t.Errorf("validateScoreRange(%v, %v) error=%v, wantErr=%v", c.score, c.maxScore, gotErr, c.wantErr)
		}
	}
}

// validateScoreRange is a pure helper extracted for testability.
func validateScoreRange(score, maxScore float64) error {
	if score < 0 {
		return errorScoreNegative
	}
	if score > maxScore {
		return errorScoreExceedsMax
	}
	return nil
}

var (
	errorScoreNegative   = scoreRangeError("score cannot be negative")
	errorScoreExceedsMax = scoreRangeError("score exceeds maximum")
)

type scoreRangeError string

func (e scoreRangeError) Error() string { return string(e) }
