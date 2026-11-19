package commands

import (
	"context"
	"fmt"
	"strings"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type SettingsCommandHandler struct {
	db *mongo.Database
}

func NewSettingsCommandHandler(db *mongo.Database) *SettingsCommandHandler {
	return &SettingsCommandHandler{db: db}
}

func (h *SettingsCommandHandler) save(ctx context.Context, key string, value interface{}) error {
	_, err := h.db.Collection("settings").ReplaceOne(ctx, bson.M{"_id": key}, value, options.Replace().SetUpsert(true))
	if err != nil {
		return fmt.Errorf("failed to save %s settings: %w", key, err)
	}
	return nil
}

// SaveTieBreakRules validates and stores the ordered tie-break rules.
func (h *SettingsCommandHandler) SaveTieBreakRules(ctx context.Context, rules []models.TieBreakRule) error {
	if len(rules) > 10 {
		return invalid("Use at most 10 tie-break rules.")
	}
	seen := map[string]bool{}
	clean := make([]models.TieBreakRule, 0, len(rules))
	for _, rule := range rules {
		collection := map[string]string{"criterion": "criteria", "round": "rounds"}[rule.Type]
		if collection == "" {
			return invalid("Tie-break rules compare a criterion or a round.")
		}
		key := rule.Type + rule.ID.Hex()
		if seen[key] {
			return invalid("Each criterion or round can appear only once.")
		}
		seen[key] = true
		n, err := h.db.Collection(collection).CountDocuments(ctx, bson.M{"_id": rule.ID})
		if err != nil {
			return fmt.Errorf("failed to check tie-break rule: %w", err)
		}
		if n == 0 {
			return invalid("A tie-break rule points to a %s that no longer exists.", map[string]string{"criterion": "criterion", "round": "round"}[rule.Type])
		}
		clean = append(clean, models.TieBreakRule{Type: rule.Type, ID: rule.ID})
	}
	return h.save(ctx, models.SettingsTieBreak, models.TieBreakSettings{Rules: clean, UpdatedAt: time.Now()})
}

// SaveProjectorState validates and stores what public screens may show.
func (h *SettingsCommandHandler) SaveProjectorState(ctx context.Context, state *models.ProjectorState) error {
	switch state.Mode {
	case models.ProjectorLive, models.ProjectorHidden, models.ProjectorReveal:
	default:
		return invalid("Choose live, hidden or reveal.")
	}
	switch state.Source {
	case "overall":
		state.SourceID = ""
	case "cut", "round":
		id, err := primitive.ObjectIDFromHex(state.SourceID)
		if err != nil {
			return invalid("Choose which %s to rank by.", state.Source)
		}
		collection := map[string]string{"cut": "cuts", "round": "rounds"}[state.Source]
		n, err := h.db.Collection(collection).CountDocuments(ctx, bson.M{"_id": id})
		if err != nil {
			return fmt.Errorf("failed to check projector source: %w", err)
		}
		if n == 0 {
			return invalid("That %s no longer exists.", state.Source)
		}
	default:
		return invalid("Rank by overall, a cut or a round.")
	}
	if strings.TrimSpace(state.Division) == "" {
		state.Division = "All"
	}
	if state.TopN < 0 || state.TopN > 200 {
		return invalid("Show between 1 and 200 places, or everyone.")
	}
	if state.Revealed < 0 {
		state.Revealed = 0
	}
	if len(state.Message) > 200 {
		return invalid("Keep the message under 200 characters.")
	}
	state.UpdatedAt = time.Now()
	return h.save(ctx, models.SettingsProjector, state)
}
