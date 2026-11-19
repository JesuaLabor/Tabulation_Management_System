package models

import "time"

// PublicEntry is one placement as public screens see it. Scores are left out unless the
// organizer chose to show them.
type PublicEntry struct {
	Rank           int      `json:"rank"`
	Label          string   `json:"label"` // "Winner", "1st runner-up", …
	ContestantName string   `json:"contestant_name"`
	PageantNumber  int      `json:"pageant_number"`
	Category       string   `json:"category,omitempty"`
	IsTied         bool     `json:"is_tied,omitempty"`
	WeightedScore  *float64 `json:"weighted_score,omitempty"`
	Percentage     *float64 `json:"percentage,omitempty"`
}

// PublicResults is everything the projector and the public results page receive.
type PublicResults struct {
	Mode       string        `json:"mode"`
	Title      string        `json:"title"`
	Division   string        `json:"division"`
	ShowScores bool          `json:"show_scores"`
	Message    string        `json:"message,omitempty"`
	Total      int           `json:"total"`    // placements in play
	Revealed   int           `json:"revealed"` // reveal mode: how many of them are shown
	Entries    []PublicEntry `json:"entries"`
	UpdatedAt  time.Time     `json:"updated_at"`
}
