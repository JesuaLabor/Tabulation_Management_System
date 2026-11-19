package handlers

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"

	"github.com/jung-kurt/gofpdf"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type ScoreSheetPDFHandler struct {
	scoreQuery      *queries.ScoreQueryHandler
	contestantQuery *queries.ContestantQueryHandler
	judgeQuery      *queries.JudgeQueryHandler
	criteriaQuery   *queries.CriteriaQueryHandler
	roundQuery      *queries.RoundQueryHandler
	branding        *queries.BrandingQueryHandler
}

func NewScoreSheetPDFHandler(
	scoreQuery *queries.ScoreQueryHandler,
	contestantQuery *queries.ContestantQueryHandler,
	judgeQuery *queries.JudgeQueryHandler,
	criteriaQuery *queries.CriteriaQueryHandler,
	roundQuery *queries.RoundQueryHandler,
	brandQuery *queries.BrandingQueryHandler,
) *ScoreSheetPDFHandler {
	return &ScoreSheetPDFHandler{
		scoreQuery:      scoreQuery,
		contestantQuery: contestantQuery,
		judgeQuery:      judgeQuery,
		criteriaQuery:   criteriaQuery,
		roundQuery:      roundQuery,
		branding:        brandQuery,
	}
}

// GenerateBlankScoreSheet generates a blank score sheet for judges to print and fill manually
func (h *ScoreSheetPDFHandler) GenerateBlankScoreSheet(w http.ResponseWriter, r *http.Request) {
	judgeIDStr := r.URL.Query().Get("judge_id")
	roundIDStr := r.URL.Query().Get("round_id")

	var judgeID, roundID *primitive.ObjectID
	if judgeIDStr != "" {
		id, err := primitive.ObjectIDFromHex(judgeIDStr)
		if err != nil {
			http.Error(w, "Invalid judge ID", http.StatusBadRequest)
			return
		}
		judgeID = &id
	}

	if roundIDStr != "" {
		id, err := primitive.ObjectIDFromHex(roundIDStr)
		if err != nil {
			http.Error(w, "Invalid round ID", http.StatusBadRequest)
			return
		}
		roundID = &id
	}

	// Fetch data
	contestants, err := h.contestantQuery.GetAllContestants(r.Context())
	if err != nil {
		http.Error(w, "Failed to fetch contestants", http.StatusInternalServerError)
		return
	}

	criteria, err := h.criteriaQuery.GetAllCriteria(r.Context())
	if err != nil {
		http.Error(w, "Failed to fetch criteria", http.StatusInternalServerError)
		return
	}

	// Filter criteria by round if specified
	if roundID != nil {
		var filtered []*models.Criteria
		for _, c := range criteria {
			if c.RoundID == *roundID {
				filtered = append(filtered, c)
			}
		}
		criteria = filtered
	}

	var judgeName string
	if judgeID != nil {
		judge, err := h.judgeQuery.GetJudgeByID(r.Context(), *judgeID)
		if err == nil {
			judgeName = judge.Name
		}
	}

	// Fetch active branding
	eventName := "ARIHU Tabulation Solutions"
	brand, _ := h.branding.GetActiveBranding(r.Context())
	if brand != nil {
		eventName = brand.EventName
	}

	// Generate PDF with landscape orientation for better table fit
	pdf := gofpdf.New("L", "mm", "A4", "")
	pdf.AddPage()
	pdf.SetMargins(10, 10, 10)

	// Logo handling
	if brand != nil && brand.EventLogo != "" {
		var logoData io.Reader
		var format string

		if strings.HasPrefix(brand.EventLogo, "data:image/") {
			parts := strings.Split(brand.EventLogo, ",")
			if len(parts) == 2 {
				formatPart := strings.TrimPrefix(strings.Split(parts[0], ";")[0], "data:image/")
				format = formatPart
				data, derr := base64.StdEncoding.DecodeString(parts[1])
				if derr == nil {
					logoData = bytes.NewReader(data)
				}
			}
		} else if strings.HasPrefix(brand.EventLogo, "http") {
			resp, herr := http.Get(brand.EventLogo)
			if herr == nil && resp.StatusCode == http.StatusOK {
				defer resp.Body.Close()
				data, _ := io.ReadAll(resp.Body)
				logoData = bytes.NewReader(data)
				if strings.Contains(brand.EventLogo, ".png") {
					format = "png"
				} else {
					format = "jpg"
				}
			}
		}

		if logoData != nil {
			pdf.RegisterImageOptionsReader("event_logo", gofpdf.ImageOptions{ImageType: format}, logoData)
			pdf.ImageOptions("event_logo", 10, 10, 25, 0, false, gofpdf.ImageOptions{ImageType: format}, 0, "")
		}
	}

	// Event Name Top Center
	pdf.SetFont("Arial", "B", 14)
	pdf.SetTextColor(70, 130, 180)
	pdf.CellFormat(0, 10, eventName, "", 1, "C", false, 0, "")

	// Title - Centered
	pdf.SetFont("Arial", "B", 16)
	pdf.SetTextColor(0, 0, 0)
	pageWidth, _ := pdf.GetPageSize()
	titleWidth := pdf.GetStringWidth("OFFICIAL SCORE SHEET")
	pdf.SetX((pageWidth - titleWidth) / 2)
	pdf.Cell(titleWidth, 10, "OFFICIAL SCORE SHEET")
	pdf.Ln(12)

	// Event Info
	pdf.SetFont("Arial", "", 10)
	pdf.Cell(0, 6, fmt.Sprintf("Date: %s", time.Now().Format("January 2, 2006")))
	pdf.Ln(5)
	if judgeName != "" {
		pdf.Cell(0, 6, fmt.Sprintf("Judge: %s", judgeName))
		pdf.Ln(5)
	}
	pdf.Ln(3)

	// Instructions
	pdf.SetFont("Arial", "I", 9)
	pdf.MultiCell(0, 5, "Instructions: Please score each contestant for each criterion. Ensure all scores are within the maximum allowed range.", "", "", false)
	pdf.Ln(5)

	// Table Header with better proportions
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(70, 130, 180)  // Steel blue
	pdf.SetTextColor(255, 255, 255) // White text

	// Improved column widths for landscape
	colContestant := 60.0
	colCriteria := 70.0
	colMaxScore := 30.0
	colScore := 30.0
	colComments := 70.0

	pdf.CellFormat(colContestant, 8, "Contestant", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colCriteria, 8, "Criteria", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colMaxScore, 8, "Max Score", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colScore, 8, "Score", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colComments, 8, "Comments", "1", 1, "C", true, 0, "")

	// Reset text color
	pdf.SetTextColor(0, 0, 0)

	// Table Body with alternating row colors
	pdf.SetFont("Arial", "", 8)
	rowNum := 0
	for _, contestant := range contestants {
		for i, criterion := range criteria {
			// Alternating row background
			if rowNum%2 == 0 {
				pdf.SetFillColor(245, 245, 245)
			} else {
				pdf.SetFillColor(255, 255, 255)
			}

			// Contestant name (only on first criterion)
			if i == 0 {
				pdf.CellFormat(colContestant, 7, fmt.Sprintf("#%d %s", contestant.PageantNumber, contestant.Name), "1", 0, "L", true, 0, "")
			} else {
				pdf.CellFormat(colContestant, 7, "", "1", 0, "L", true, 0, "")
			}

			pdf.CellFormat(colCriteria, 7, criterion.Name, "1", 0, "L", true, 0, "")
			pdf.CellFormat(colMaxScore, 7, fmt.Sprintf("%.0f", criterion.MaxScore), "1", 0, "C", true, 0, "")
			pdf.CellFormat(colScore, 7, "", "1", 0, "C", true, 0, "")
			pdf.CellFormat(colComments, 7, "", "1", 1, "L", true, 0, "")

			rowNum++
		}
		pdf.Ln(1)
	}

	// Footer
	pdf.Ln(8)
	pdf.SetFont("Arial", "I", 9)
	pdf.Cell(0, 5, "Judge Signature: _________________________________     Date: ___________________")

	// Output
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", "attachment; filename=blank_score_sheet.pdf")

	err = pdf.Output(w)
	if err != nil {
		http.Error(w, "Failed to generate PDF", http.StatusInternalServerError)
		return
	}
}

// GenerateFilledScoreSheet generates a filled score sheet showing what a judge has scored
func (h *ScoreSheetPDFHandler) GenerateFilledScoreSheet(w http.ResponseWriter, r *http.Request) {
	judgeIDStr := r.URL.Query().Get("judge_id")
	if judgeIDStr == "" {
		http.Error(w, "Judge ID is required", http.StatusBadRequest)
		return
	}

	judgeID, err := primitive.ObjectIDFromHex(judgeIDStr)
	if err != nil {
		http.Error(w, "Invalid judge ID", http.StatusBadRequest)
		return
	}

	// Fetch judge
	judge, err := h.judgeQuery.GetJudgeByID(r.Context(), judgeID)
	if err != nil {
		http.Error(w, "Judge not found", http.StatusNotFound)
		return
	}

	// Fetch scores
	scores, err := h.scoreQuery.GetScoresByJudge(r.Context(), judgeID)
	if err != nil {
		http.Error(w, "Failed to fetch scores", http.StatusInternalServerError)
		return
	}

	// Fetch all contestants
	contestants, err := h.contestantQuery.GetAllContestants(r.Context())
	if err != nil {
		http.Error(w, "Failed to fetch contestants", http.StatusInternalServerError)
		return
	}

	// Fetch all criteria
	criteria, err := h.criteriaQuery.GetAllCriteria(r.Context())
	if err != nil {
		http.Error(w, "Failed to fetch criteria", http.StatusInternalServerError)
		return
	}

	// Create score map for quick lookup
	scoreMap := make(map[string]float64)
	commentMap := make(map[string]string)
	for _, score := range scores {
		key := fmt.Sprintf("%s-%s", score.ContestantID.Hex(), score.CriteriaID.Hex())
		scoreMap[key] = score.Score
		commentMap[key] = score.Comments
	}

	// Fetch active branding
	eventName := "ARIHU Tabulation Solutions"
	brand, _ := h.branding.GetActiveBranding(r.Context())
	if brand != nil {
		eventName = brand.EventName
	}

	// Generate PDF with landscape orientation
	pdf := gofpdf.New("L", "mm", "A4", "")
	pdf.AddPage()
	pdf.SetMargins(10, 10, 10)

	// Logo handling
	if brand != nil && brand.EventLogo != "" {
		var logoData io.Reader
		var format string

		if strings.HasPrefix(brand.EventLogo, "data:image/") {
			parts := strings.Split(brand.EventLogo, ",")
			if len(parts) == 2 {
				formatPart := strings.TrimPrefix(strings.Split(parts[0], ";")[0], "data:image/")
				format = formatPart
				data, derr := base64.StdEncoding.DecodeString(parts[1])
				if derr == nil {
					logoData = bytes.NewReader(data)
				}
			}
		} else if strings.HasPrefix(brand.EventLogo, "http") {
			resp, herr := http.Get(brand.EventLogo)
			if herr == nil && resp.StatusCode == http.StatusOK {
				defer resp.Body.Close()
				data, _ := io.ReadAll(resp.Body)
				logoData = bytes.NewReader(data)
				if strings.Contains(brand.EventLogo, ".png") {
					format = "png"
				} else {
					format = "jpg"
				}
			}
		}

		if logoData != nil {
			pdf.RegisterImageOptionsReader("event_logo", gofpdf.ImageOptions{ImageType: format}, logoData)
			pdf.ImageOptions("event_logo", 10, 10, 25, 0, false, gofpdf.ImageOptions{ImageType: format}, 0, "")
		}
	}

	// Event Name Top Center
	pdf.SetFont("Arial", "B", 14)
	pdf.SetTextColor(70, 130, 180)
	pdf.CellFormat(0, 10, eventName, "", 1, "C", false, 0, "")

	// Title - Centered
	pdf.SetFont("Arial", "B", 16)
	pdf.SetTextColor(0, 0, 0)
	pageWidth, _ := pdf.GetPageSize()
	titleWidth := pdf.GetStringWidth("OFFICIAL SCORE SHEET")
	pdf.SetX((pageWidth - titleWidth) / 2)
	pdf.Cell(titleWidth, 10, "OFFICIAL SCORE SHEET")
	pdf.Ln(12)

	// Event Info
	pdf.SetFont("Arial", "", 10)
	pdf.Cell(0, 6, fmt.Sprintf("Date: %s", time.Now().Format("January 2, 2006")))
	pdf.Ln(5)
	pdf.Cell(0, 6, fmt.Sprintf("Judge: %s", judge.Name))
	pdf.Ln(8)

	// Table Header with better proportions
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(70, 130, 180)  // Steel blue
	pdf.SetTextColor(255, 255, 255) // White text

	// Improved column widths for landscape
	colContestant := 60.0
	colCriteria := 70.0
	colMaxScore := 30.0
	colScore := 30.0
	colComments := 70.0

	pdf.CellFormat(colContestant, 8, "Contestant", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colCriteria, 8, "Criteria", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colMaxScore, 8, "Max Score", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colScore, 8, "Score", "1", 0, "C", true, 0, "")
	pdf.CellFormat(colComments, 8, "Comments", "1", 1, "C", true, 0, "")

	// Reset text color
	pdf.SetTextColor(0, 0, 0)

	// Table Body with alternating row colors
	pdf.SetFont("Arial", "", 8)
	rowNum := 0
	for _, contestant := range contestants {
		for i, criterion := range criteria {
			key := fmt.Sprintf("%s-%s", contestant.ID.Hex(), criterion.ID.Hex())
			score, hasScore := scoreMap[key]
			comment := commentMap[key]

			// Alternating row background
			if rowNum%2 == 0 {
				pdf.SetFillColor(245, 245, 245)
			} else {
				pdf.SetFillColor(255, 255, 255)
			}

			// Contestant name (only on first criterion)
			if i == 0 {
				pdf.CellFormat(colContestant, 7, fmt.Sprintf("#%d %s", contestant.PageantNumber, contestant.Name), "1", 0, "L", true, 0, "")
			} else {
				pdf.CellFormat(colContestant, 7, "", "1", 0, "L", true, 0, "")
			}

			pdf.CellFormat(colCriteria, 7, criterion.Name, "1", 0, "L", true, 0, "")
			pdf.CellFormat(colMaxScore, 7, fmt.Sprintf("%.0f", criterion.MaxScore), "1", 0, "C", true, 0, "")

			if hasScore {
				pdf.SetFont("Arial", "B", 8)
				pdf.CellFormat(colScore, 7, fmt.Sprintf("%.1f", score), "1", 0, "C", true, 0, "")
				pdf.SetFont("Arial", "", 8)
			} else {
				pdf.CellFormat(colScore, 7, "-", "1", 0, "C", true, 0, "")
			}

			if len(comment) > 35 {
				comment = comment[:32] + "..."
			}
			pdf.CellFormat(colComments, 7, comment, "1", 1, "L", true, 0, "")

			rowNum++
		}
		pdf.Ln(1)
	}

	// Footer
	pdf.Ln(8)
	pdf.SetFont("Arial", "I", 9)
	pdf.Cell(0, 5, fmt.Sprintf("Generated: %s", time.Now().Format("2006-01-02 15:04:05")))

	// Output
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=score_sheet_%s.pdf", judge.Name))

	err = pdf.Output(w)
	if err != nil {
		http.Error(w, "Failed to generate PDF", http.StatusInternalServerError)
		return
	}
}
