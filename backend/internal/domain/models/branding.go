package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// DivisionConfig represents a dynamic competition category or division
type DivisionConfig struct {
	ID          string `json:"id" bson:"id"`                                     // Unique identifier, e.g., "dance", "ai", "male"
	Name        string `json:"name" bson:"name"`                                 // Display name, e.g., "Dance Competition", "AI & ML"
	Icon        string `json:"icon" bson:"icon"`                                 // Emoji or symbol, e.g., "💃", "🤖", "👨"
	Color       string `json:"color" bson:"color"`                               // Hex or accent color, e.g., "#ec4899"
	Description string `json:"description,omitempty" bson:"description,omitempty"` // Optional subtitle or focus
}

// BrandingConfig represents the branding configuration for an event
type BrandingConfig struct {
	ID                primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	EventName         string             `json:"event_name" bson:"event_name"`
	EventLogo         string             `json:"event_logo" bson:"event_logo"`           // URL or base64
	ReportLogo        string             `json:"report_logo" bson:"report_logo"`         // PNG/JPG data URL printed on PDF reports; empty = use EventLogo
	PrimaryColor      string             `json:"primary_color" bson:"primary_color"`     // Hex color
	SecondaryColor    string             `json:"secondary_color" bson:"secondary_color"` // Hex color
	AccentColor       string             `json:"accent_color" bson:"accent_color"`       // Hex color
	BackgroundColor   string             `json:"background_color" bson:"background_color"`
	TextColor         string             `json:"text_color" bson:"text_color"`
	FontFamily        string             `json:"font_family" bson:"font_family"`
	Theme             string             `json:"theme" bson:"theme"` // "light" or "dark"
	ShowPoweredBy     bool               `json:"show_powered_by" bson:"show_powered_by"`
	CustomCSS         string             `json:"custom_css" bson:"custom_css"`
	ProjectorTitle    string             `json:"projector_title" bson:"projector_title"`
	ProjectorSubtitle string             `json:"projector_subtitle" bson:"projector_subtitle"`
	FooterText        string             `json:"footer_text" bson:"footer_text"`
	CategoryMode      string             `json:"category_mode" bson:"category_mode"` // "both", "female_only", "male_only", "custom"
	Divisions         []DivisionConfig   `json:"divisions" bson:"divisions"`         // Dynamic list of custom divisions
	IsActive          bool               `json:"is_active" bson:"is_active"`
	CreatedAt         time.Time          `json:"created_at" bson:"created_at"`
	UpdatedAt         time.Time          `json:"updated_at" bson:"updated_at"`
}
