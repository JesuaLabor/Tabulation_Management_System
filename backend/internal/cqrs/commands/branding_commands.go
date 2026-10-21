package commands

import (
	"context"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type BrandingCommandHandler struct {
	collection *mongo.Collection
}

func NewBrandingCommandHandler(collection *mongo.Collection) *BrandingCommandHandler {
	return &BrandingCommandHandler{
		collection: collection,
	}
}

func (h *BrandingCommandHandler) CreateBranding(ctx context.Context, branding *models.BrandingConfig) error {
	branding.ID = primitive.NewObjectID()
	branding.CreatedAt = time.Now()
	branding.UpdatedAt = time.Now()

	if branding.CategoryMode == "" {
		branding.CategoryMode = "both"
	}

	// If this is set as active, deactivate all others
	if branding.IsActive {
		_, err := h.collection.UpdateMany(ctx, bson.M{}, bson.M{"$set": bson.M{"is_active": false}})
		if err != nil {
			return err
		}
	}

	_, err := h.collection.InsertOne(ctx, branding)
	return err
}

func (h *BrandingCommandHandler) UpdateBranding(ctx context.Context, id primitive.ObjectID, branding *models.BrandingConfig) error {
	branding.UpdatedAt = time.Now()
	if branding.CategoryMode == "" {
		branding.CategoryMode = "both"
	}

	// If this is set as active, deactivate all others
	if branding.IsActive {
		_, err := h.collection.UpdateMany(ctx, bson.M{"_id": bson.M{"$ne": id}}, bson.M{"$set": bson.M{"is_active": false}})
		if err != nil {
			return err
		}
	}

	update := bson.M{
		"$set": bson.M{
			"event_name":         branding.EventName,
			"event_logo":         branding.EventLogo,
			"primary_color":      branding.PrimaryColor,
			"secondary_color":    branding.SecondaryColor,
			"accent_color":       branding.AccentColor,
			"background_color":   branding.BackgroundColor,
			"text_color":         branding.TextColor,
			"font_family":        branding.FontFamily,
			"theme":              branding.Theme,
			"show_powered_by":    branding.ShowPoweredBy,
			"custom_css":         branding.CustomCSS,
			"projector_title":    branding.ProjectorTitle,
			"projector_subtitle": branding.ProjectorSubtitle,
			"footer_text":        branding.FooterText,
			"category_mode":      branding.CategoryMode,
			"divisions":          branding.Divisions,
			"is_active":          branding.IsActive,
			"updated_at":         branding.UpdatedAt,
		},
	}

	_, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	return err
}

func (h *BrandingCommandHandler) DeleteBranding(ctx context.Context, id primitive.ObjectID) error {
	_, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	return err
}

func (h *BrandingCommandHandler) SetActiveBranding(ctx context.Context, id primitive.ObjectID) error {
	// Deactivate all
	_, err := h.collection.UpdateMany(ctx, bson.M{}, bson.M{"$set": bson.M{"is_active": false}})
	if err != nil {
		return err
	}

	// Activate the selected one
	_, err = h.collection.UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{"is_active": true, "updated_at": time.Now()}})
	return err
}
