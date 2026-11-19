package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type BrandingQueryHandler struct {
	collection *mongo.Collection
}

func NewBrandingQueryHandler(collection *mongo.Collection) *BrandingQueryHandler {
	return &BrandingQueryHandler{
		collection: collection,
	}
}

func (h *BrandingQueryHandler) GetBrandingByID(ctx context.Context, id primitive.ObjectID) (*models.BrandingConfig, error) {
	var branding models.BrandingConfig
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&branding)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("branding not found")
		}
		return nil, fmt.Errorf("failed to get branding: %w", err)
	}
	return &branding, nil
}

func (h *BrandingQueryHandler) GetAllBranding(ctx context.Context) ([]*models.BrandingConfig, error) {
	cursor, err := h.collection.Find(ctx, bson.M{})
	if err != nil {
		return nil, fmt.Errorf("failed to get branding configs: %w", err)
	}
	defer cursor.Close(ctx)

	var brandings []*models.BrandingConfig
	if err = cursor.All(ctx, &brandings); err != nil {
		return nil, fmt.Errorf("failed to decode branding configs: %w", err)
	}

	return brandings, nil
}

func (h *BrandingQueryHandler) GetActiveBranding(ctx context.Context) (*models.BrandingConfig, error) {
	var branding models.BrandingConfig
	err := h.collection.FindOne(ctx, bson.M{"is_active": true}).Decode(&branding)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			// Return default branding if none is active
			return h.getDefaultBranding(), nil
		}
		return nil, fmt.Errorf("failed to get active branding: %w", err)
	}
	return &branding, nil
}

func (h *BrandingQueryHandler) getDefaultBranding() *models.BrandingConfig {
	return &models.BrandingConfig{
		EventName:         "ARIHU Tabulation Solutions",
		EventLogo:         "",
		PrimaryColor:      "#8b5cf6",
		SecondaryColor:    "#6366f1",
		AccentColor:       "#14b8a6",
		BackgroundColor:   "#0f172a",
		TextColor:         "#ffffff",
		FontFamily:        "Inter, system-ui, sans-serif",
		Theme:             "dark",
		ShowPoweredBy:     true,
		ProjectorTitle:    "Live Results",
		ProjectorSubtitle: "",
		FooterText:        "Powered by ARIHU Tabulation Solutions",
		IsActive:          false,
	}
}
