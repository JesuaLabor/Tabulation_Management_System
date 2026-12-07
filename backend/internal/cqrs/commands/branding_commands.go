package commands

import (
	"bytes"
	"context"
	"encoding/base64"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"regexp"
	"strings"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type BrandingCommandHandler struct {
	collection *mongo.Collection
	db         *mongo.Database
}

func NewBrandingCommandHandler(collection *mongo.Collection, db *mongo.Database) *BrandingCommandHandler {
	return &BrandingCommandHandler{
		collection: collection,
		db:         db,
	}
}

// maxReportLogoBytes is the largest report logo accepted (the image itself, before base64).
const maxReportLogoBytes = 3 << 20

// validateReportLogo accepts an empty logo or an uploaded PNG, JPEG or GIF. Reports are made
// without internet, so a link isn't accepted, and the PDF library can't print other formats
// (an SVG, for example).
func validateReportLogo(logo string) error {
	if logo == "" {
		return nil
	}
	parts := strings.SplitN(logo, ",", 2)
	if len(parts) != 2 || !strings.HasPrefix(parts[0], "data:image/") || !strings.Contains(parts[0], ";base64") {
		return invalid("Upload the report logo as a PNG or JPG file.")
	}
	data, err := base64.StdEncoding.DecodeString(parts[1])
	if err != nil {
		return invalid("The report logo could not be read. Upload it again.")
	}
	if len(data) > maxReportLogoBytes {
		return invalid("The report logo is %.1f MB. The limit is %d MB.", float64(len(data))/(1<<20), maxReportLogoBytes>>20)
	}
	if _, _, err := image.DecodeConfig(bytes.NewReader(data)); err != nil {
		return invalid("The report logo must be a PNG or JPG image; PDF reports can't print SVG or other formats.")
	}
	return nil
}

// divisionNameFilter matches a division name the way the rest of the app does: ignoring case.
func divisionNameFilter(field, name string) bson.M {
	return bson.M{field: bson.M{"$regex": "^" + regexp.QuoteMeta(name) + "$", "$options": "i"}}
}

// syncDivisions keeps rounds and contestants, which refer to a division by name, in step with a
// branding save of the active layout. A renamed division (same id, new name) is renamed on them too; a removed
// division that rounds or contestants still use is refused, since they would silently lose it.
func (h *BrandingCommandHandler) syncDivisions(ctx context.Context, id primitive.ObjectID, next []models.DivisionConfig, activeNow, releaseRounds bool) error {
	if h.db == nil {
		return nil
	}
	var current models.BrandingConfig
	if err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&current); err != nil {
		if err == mongo.ErrNoDocuments {
			return nil
		}
		return err
	}
	// Contestants belong to the event, so only the active layout's divisions are checked.
	if !current.IsActive && !activeNow {
		return nil
	}
	kept := make(map[string]models.DivisionConfig, len(next))
	for _, d := range next {
		kept[d.ID] = d
	}
	type rename struct{ from, to string }
	var renames []rename
	var removed []*DivisionInUseError
	for _, old := range current.Divisions {
		now, stays := kept[old.ID]
		switch {
		case !stays:
			contestants, err := h.db.Collection("contestants").CountDocuments(ctx, divisionNameFilter("category", old.Name))
			if err != nil {
				return err
			}
			cursor, err := h.db.Collection("rounds").Find(ctx, divisionNameFilter("division", old.Name),
				options.Find().SetSort(bson.D{{Key: "order", Value: 1}}).SetProjection(bson.M{"name": 1}))
			if err != nil {
				return err
			}
			var named []struct {
				Name string `bson:"name"`
			}
			if err := cursor.All(ctx, &named); err != nil {
				return err
			}
			use := &DivisionInUseError{Division: old.Name, Contestants: contestants}
			for _, r := range named {
				use.Rounds = append(use.Rounds, r.Name)
			}
			removed = append(removed, use)
		case now.Name != old.Name:
			renames = append(renames, rename{old.Name, now.Name})
		}
	}
	// Nothing is changed until every removal is allowed. Contestants must be moved by hand; rounds
	// limited to the division can be opened to every division when the admin says so.
	for _, use := range removed {
		if use.Contestants > 0 {
			return use
		}
	}
	for _, use := range removed {
		if len(use.Rounds) > 0 && !releaseRounds {
			return use
		}
	}
	for _, use := range removed {
		if len(use.Rounds) == 0 {
			continue
		}
		if _, err := h.db.Collection("rounds").UpdateMany(ctx, divisionNameFilter("division", use.Division),
			bson.M{"$unset": bson.M{"division": ""}, "$set": bson.M{"updated_at": time.Now()}}); err != nil {
			return err
		}
	}
	for _, r := range renames {
		if _, err := h.db.Collection("contestants").UpdateMany(ctx, divisionNameFilter("category", r.from), bson.M{"$set": bson.M{"category": r.to}}); err != nil {
			return err
		}
		if _, err := h.db.Collection("rounds").UpdateMany(ctx, divisionNameFilter("division", r.from), bson.M{"$set": bson.M{"division": r.to}}); err != nil {
			return err
		}
	}
	return nil
}

func (h *BrandingCommandHandler) CreateBranding(ctx context.Context, branding *models.BrandingConfig) error {
	if err := validateReportLogo(branding.ReportLogo); err != nil {
		return err
	}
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

// releaseRounds opens rounds limited to a removed division to every division instead of refusing.
func (h *BrandingCommandHandler) UpdateBranding(ctx context.Context, id primitive.ObjectID, branding *models.BrandingConfig, releaseRounds bool) error {
	branding.UpdatedAt = time.Now()
	if branding.CategoryMode == "" {
		branding.CategoryMode = "both"
	}
	if err := validateReportLogo(branding.ReportLogo); err != nil {
		return err
	}

	if err := h.syncDivisions(ctx, id, branding.Divisions, branding.IsActive, releaseRounds); err != nil {
		return err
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
			"report_logo":        branding.ReportLogo,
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
