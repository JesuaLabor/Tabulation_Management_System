package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Settings documents live in the "settings" collection, one document per key.
const (
	SettingsTieBreak  = "tiebreak"
	SettingsProjector = "projector"
)

// TieBreakRule names a criterion or round whose score decides between contestants who tie on
// the total. Rules are applied in order.
type TieBreakRule struct {
	Type string             `json:"type" bson:"type"` // "criterion" or "round"
	ID   primitive.ObjectID `json:"id" bson:"id"`
	Name string             `json:"name,omitempty" bson:"-"` // filled in when read
}

type TieBreakSettings struct {
	Rules     []TieBreakRule `json:"rules" bson:"rules"`
	UpdatedAt time.Time      `json:"updated_at" bson:"updated_at"`
}

// Projector modes.
const (
	ProjectorLive   = "live"   // the leaderboard updates as scores arrive
	ProjectorHidden = "hidden" // nothing is shown until the organizer is ready
	ProjectorReveal = "reveal" // placements appear one at a time, last place first
)

// ProjectorState is what the projector and the public results page show. The organizer changes
// it from the admin console; public screens only ever receive what it allows.
type ProjectorState struct {
	Mode       string    `json:"mode" bson:"mode"`
	Source     string    `json:"source" bson:"source"` // "overall", "cut" or "round"
	SourceID   string    `json:"source_id,omitempty" bson:"source_id,omitempty"`
	Division   string    `json:"division" bson:"division"` // "All" or a division name
	TopN       int       `json:"top_n" bson:"top_n"`       // places in play; 0 means everyone
	ShowScores bool      `json:"show_scores" bson:"show_scores"`
	ActiveOnly bool      `json:"active_only" bson:"active_only"` // leave out eliminated and withdrawn contestants
	Revealed   int       `json:"revealed" bson:"revealed"`       // reveal mode: placements shown, counted from the last
	Message    string    `json:"message,omitempty" bson:"message,omitempty"`
	UpdatedAt  time.Time `json:"updated_at" bson:"updated_at"`
}

// DefaultProjectorState keeps the projector's original behaviour: a live overall top 10.
func DefaultProjectorState() ProjectorState {
	return ProjectorState{
		Mode:       ProjectorLive,
		Source:     "overall",
		Division:   "All",
		TopN:       10,
		ShowScores: true,
	}
}
