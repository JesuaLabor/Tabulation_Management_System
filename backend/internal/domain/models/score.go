package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Score struct {
	ID           primitive.ObjectID  `json:"id" bson:"_id,omitempty"`
	ContestantID primitive.ObjectID  `json:"contestant_id" bson:"contestant_id"`
	JudgeID      primitive.ObjectID  `json:"judge_id" bson:"judge_id"`
	CriteriaID   primitive.ObjectID  `json:"criteria_id" bson:"criteria_id"`
	RoundID      primitive.ObjectID  `json:"round_id" bson:"round_id"`
	EventID      *primitive.ObjectID `json:"event_id,omitempty" bson:"event_id,omitempty"`
	Score        float64             `json:"score" bson:"score"`
	Comments     string              `json:"comments" bson:"comments"`
	CreatedAt    time.Time           `json:"created_at" bson:"created_at"`
	UpdatedAt    time.Time           `json:"updated_at" bson:"updated_at"`
}

// ScoreAggregate represents aggregated score data for reporting
type ScoreAggregate struct {
	ContestantID   primitive.ObjectID `json:"contestant_id" bson:"contestant_id"`
	ContestantName string             `json:"contestant_name" bson:"contestant_name"`
	Category       string             `json:"category,omitempty" bson:"category,omitempty"`
	PageantNumber  int                `json:"pageant_number" bson:"pageant_number"`
	RoundID        primitive.ObjectID `json:"round_id,omitempty" bson:"round_id,omitempty"`
	RoundName      string             `json:"round_name,omitempty" bson:"round_name,omitempty"`
	CutID          primitive.ObjectID `json:"cut_id,omitempty" bson:"cut_id,omitempty"`
	CutName        string             `json:"cut_name,omitempty" bson:"cut_name,omitempty"`
	CriteriaID     primitive.ObjectID `json:"criteria_id,omitempty" bson:"criteria_id,omitempty"`
	CriteriaName   string             `json:"criteria_name,omitempty" bson:"criteria_name,omitempty"`
	JudgeID        primitive.ObjectID `json:"judge_id,omitempty" bson:"judge_id,omitempty"`
	JudgeName      string             `json:"judge_name,omitempty" bson:"judge_name,omitempty"`
	TotalScore     float64            `json:"total_score" bson:"total_score"`
	WeightedScore  float64            `json:"weighted_score" bson:"weighted_score"`
	AverageScore   float64            `json:"average_score" bson:"average_score"`
	// RoundWeight    float64            `json:"round_weight,omitempty" bson:"round_weight,omitempty"`
	Rank   int    `json:"rank,omitempty" bson:"rank,omitempty"`
	IsTied bool   `json:"is_tied,omitempty" bson:"is_tied,omitempty"` // still tied after the tie-break rules
	// TieBreak explains how a tie on the total was settled, or that it could not be.
	TieBreak         string `json:"tie_break,omitempty" bson:"-"`
	ContestantStatus string `json:"contestant_status,omitempty" bson:"contestant_status,omitempty"`
	Status           string `json:"status,omitempty" bson:"status,omitempty"` // "Advanced", "Eliminated", "Waitlist"
}

// ScoreReportResponse wraps score results with metadata like max possible score
type ScoreReportResponse struct {
	Scores                   []*ScoreAggregate `json:"scores"`
	MaxPossibleWeightedScore float64           `json:"max_possible_weighted_score"`
}
