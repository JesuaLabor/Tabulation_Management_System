package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
)

type SettingsQueryHandler struct {
	db *mongo.Database
}

func NewSettingsQueryHandler(db *mongo.Database) *SettingsQueryHandler {
	return &SettingsQueryHandler{db: db}
}

// TieBreakRules returns the configured rules with their current names. Rules whose criterion or
// round has since been deleted are skipped.
func (h *SettingsQueryHandler) TieBreakRules(ctx context.Context) ([]models.TieBreakRule, error) {
	var settings models.TieBreakSettings
	err := h.db.Collection("settings").FindOne(ctx, bson.M{"_id": models.SettingsTieBreak}).Decode(&settings)
	if err == mongo.ErrNoDocuments {
		return []models.TieBreakRule{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("failed to read tie-break rules: %w", err)
	}

	rules := make([]models.TieBreakRule, 0, len(settings.Rules))
	for _, rule := range settings.Rules {
		collection := "criteria"
		if rule.Type == "round" {
			collection = "rounds"
		}
		var target struct {
			Name string `bson:"name"`
		}
		err := h.db.Collection(collection).FindOne(ctx, bson.M{"_id": rule.ID}).Decode(&target)
		if err == mongo.ErrNoDocuments {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("failed to resolve tie-break rule: %w", err)
		}
		rule.Name = target.Name
		rules = append(rules, rule)
	}
	return rules, nil
}

// ProjectorState returns the saved projector state, or the default when none was saved.
func (h *SettingsQueryHandler) ProjectorState(ctx context.Context) (models.ProjectorState, error) {
	state := models.DefaultProjectorState()
	err := h.db.Collection("settings").FindOne(ctx, bson.M{"_id": models.SettingsProjector}).Decode(&state)
	if err == mongo.ErrNoDocuments {
		return models.DefaultProjectorState(), nil
	}
	if err != nil {
		return state, fmt.Errorf("failed to read projector state: %w", err)
	}
	return state, nil
}
