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
)

type AwardCommandHandler struct {
	db *mongo.Database
}

func NewAwardCommandHandler(db *mongo.Database) *AwardCommandHandler {
	return &AwardCommandHandler{db: db}
}

func (h *AwardCommandHandler) validate(ctx context.Context, award *models.Award) error {
	award.Name = strings.TrimSpace(award.Name)
	if award.Name == "" {
		return invalid("Give the award a name.")
	}
	if len(award.Name) > 80 {
		return invalid("Keep the award name under 80 characters.")
	}
	collection := map[string]string{"criterion": "criteria", "round": "rounds"}[award.SourceType]
	if collection == "" {
		return invalid("An award is decided by one criterion or one round.")
	}
	n, err := h.db.Collection(collection).CountDocuments(ctx, bson.M{"_id": award.SourceID})
	if err != nil {
		return fmt.Errorf("failed to check award source: %w", err)
	}
	if n == 0 {
		return invalid("Choose the %s that decides this award.", award.SourceType)
	}
	if strings.TrimSpace(award.Division) == "" {
		award.Division = "All"
	}
	return nil
}

func (h *AwardCommandHandler) CreateAward(ctx context.Context, award *models.Award) error {
	if err := h.validate(ctx, award); err != nil {
		return err
	}
	award.ID = primitive.NewObjectID()
	award.CreatedAt = time.Now()
	award.UpdatedAt = award.CreatedAt
	if _, err := h.db.Collection("awards").InsertOne(ctx, award); err != nil {
		return fmt.Errorf("failed to create award: %w", err)
	}
	return nil
}

func (h *AwardCommandHandler) UpdateAward(ctx context.Context, id primitive.ObjectID, award *models.Award) error {
	if err := h.validate(ctx, award); err != nil {
		return err
	}
	award.UpdatedAt = time.Now()
	result, err := h.db.Collection("awards").UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{
		"name":        award.Name,
		"source_type": award.SourceType,
		"source_id":   award.SourceID,
		"division":    award.Division,
		"updated_at":  award.UpdatedAt,
	}})
	if err != nil {
		return fmt.Errorf("failed to update award: %w", err)
	}
	if result.MatchedCount == 0 {
		return fmt.Errorf("award not found")
	}
	award.ID = id
	return nil
}

func (h *AwardCommandHandler) DeleteAward(ctx context.Context, id primitive.ObjectID) error {
	result, err := h.db.Collection("awards").DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete award: %w", err)
	}
	if result.DeletedCount == 0 {
		return fmt.Errorf("award not found")
	}
	return nil
}
