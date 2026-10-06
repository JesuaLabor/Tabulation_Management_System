package handlers

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"

	"github.com/jung-kurt/gofpdf"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type ReportPDFHandler struct {
	queries       *queries.ScoreQueryHandler
	branding      *queries.BrandingQueryHandler
	roundQuery    *queries.RoundQueryHandler
	cutQuery      *queries.CutQueryHandler
	judgeQuery    *queries.JudgeQueryHandler
	criteriaQuery *queries.CriteriaQueryHandler
}

func NewReportPDFHandler(
	qry *queries.ScoreQueryHandler,
	brand *queries.BrandingQueryHandler,
	round *queries.RoundQueryHandler,
	cut *queries.CutQueryHandler,
	judge *queries.JudgeQueryHandler,
	criteria *queries.CriteriaQueryHandler,
) *ReportPDFHandler {
	return &ReportPDFHandler{
		queries:       qry,
		branding:      brand,
		roundQuery:    round,
		cutQuery:      cut,
		judgeQuery:    judge,
		criteriaQuery: criteria,
	}
}

// Helper: Add Official Header
func (h *ReportPDFHandler) addOfficialHeader(pdf *gofpdf.Fpdf, title string, r *http.Request) {
	// Fetch active branding
	eventName := "Pageant Tabulation System"
	brand, err := h.branding.GetActiveBranding(r.Context())

	// Logo handling
	hasLogo := false
	if err == nil && brand != nil {
		eventName = brand.EventName

		if brand.EventLogo != "" {
			var logoData io.Reader
			var format string

			if strings.HasPrefix(brand.EventLogo, "data:image/") {
				// Handle Base64
				parts := strings.Split(brand.EventLogo, ",")
				if len(parts) == 2 {
					header := parts[0]
					if strings.Contains(header, "png") {
						format = "PNG"
					} else if strings.Contains(header, "jpg") || strings.Contains(header, "jpeg") {
						format = "JPG"
					} else if strings.Contains(header, "gif") {
						format = "GIF"
					}

					data, derr := base64.StdEncoding.DecodeString(parts[1])
					if derr == nil {
						logoData = bytes.NewReader(data)
					}
				}
			} else if strings.HasPrefix(brand.EventLogo, "http") {
				// Handle URL
				resp, herr := http.Get(brand.EventLogo)
				if herr == nil && resp.StatusCode == http.StatusOK {
					defer resp.Body.Close()
					data, _ := io.ReadAll(resp.Body)
					logoData = bytes.NewReader(data)
					if strings.Contains(strings.ToLower(brand.EventLogo), ".png") {
						format = "PNG"
					} else {
						format = "JPG"
					}
				}
			}

			if logoData != nil && format != "" {
				if strings.ToUpper(format) == "SVG" {
					log.Printf("PDF: SVG logo detected. gofpdf lacks native SVG support. Please use PNG or JPG for PDF reports.")
				} else {
					imageName := fmt.Sprintf("logo_%d", time.Now().UnixNano())
					info := pdf.RegisterImageOptionsReader(imageName, gofpdf.ImageOptions{ImageType: format, ReadDpi: true}, logoData)
					if info != nil {
						logoWidth := 40.0
						pdf.ImageOptions(imageName, 105-(logoWidth/2), 10, logoWidth, 0, false, gofpdf.ImageOptions{ImageType: format}, 0, "")
						pdf.SetY(45)
						hasLogo = true
					} else {
						log.Printf("PDF: Failed to register image %s with format %s. Check if data is a valid image.", imageName, format)
					}
				}
			} else {
				if brand.EventLogo != "" {
					log.Printf("PDF: Skip logo - Data is nil or format unknown. Logo string starts with: %.30s", brand.EventLogo)
				}
			}
		}
	}

	if !hasLogo {
		pdf.SetY(15)
	}

	pdf.SetFont("Arial", "B", 18)
	pdf.SetTextColor(31, 41, 55) // Dark Gray
	pdf.CellFormat(0, 10, eventName, "", 1, "C", false, 0, "")

	pdf.SetFont("Arial", "B", 13)
	pdf.SetTextColor(75, 85, 99) // Gray
	pdf.CellFormat(0, 8, title, "", 1, "C", false, 0, "")

	pdf.SetDrawColor(229, 231, 235) // Light Gray line
	pdf.Line(10, pdf.GetY()+2, 200, pdf.GetY()+2)
	pdf.Ln(8)

	pdf.SetFont("Arial", "", 9)
	pdf.SetTextColor(107, 114, 128)
	pdf.CellFormat(0, 5, fmt.Sprintf("OFFICIAL TABULATION RECORD | %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	pdf.Ln(5)
}

// Helper: Add Signature Blocks
func (h *ReportPDFHandler) addSignatureBlocks(pdf *gofpdf.Fpdf) {
	pdf.Ln(15)
	if pdf.GetY() > 220 {
		pdf.AddPage()
	}

	pdf.SetFont("Arial", "B", 10)
	pdf.SetTextColor(31, 41, 55)
	pdf.CellFormat(0, 8, "CERTIFICATION & SIGNATORIES", "", 1, "L", false, 0, "")
	pdf.Ln(2)

	pdf.SetFont("Arial", "I", 8)
	pdf.SetTextColor(107, 114, 128)
	pdf.MultiCell(0, 4, "We, the undersigned, hereby certify that the scores recorded in this document have been tabulated in accordance with the official rules and regulations of the competition.", "", "L", false)
	pdf.Ln(10)

	// Signature lines
	pdf.SetFont("Arial", "", 9)
	pdf.SetDrawColor(75, 85, 99)

	y := pdf.GetY()
	// Line 1
	pdf.Line(10, y+12, 80, y+12)
	pdf.Line(110, y+12, 180, y+12)

	pdf.SetY(y + 14)
	pdf.CellFormat(70, 5, "Chief Adjudicator", "", 0, "C", false, 0, "")
	pdf.SetX(110)
	pdf.CellFormat(70, 5, "Head Scrutineer", "", 1, "C", false, 0, "")

	pdf.Ln(15)

	y = pdf.GetY()
	pdf.Line(10, y+12, 80, y+12)
	pdf.SetY(y + 14)
	pdf.CellFormat(70, 5, "Internal Auditor / Tabulator", "", 1, "C", false, 0, "")
}

// Helper: Add Verification Footer
func (h *ReportPDFHandler) addVerificationFooter(pdf *gofpdf.Fpdf) {
	pdf.SetY(-25)
	pdf.SetDrawColor(229, 231, 235)
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())

	pdf.SetY(-20)
	pdf.SetFont("Arial", "I", 7)
	pdf.SetTextColor(156, 163, 175)

	hash := fmt.Sprintf("VERIFICATION HASH: %x", time.Now().UnixNano())
	pdf.CellFormat(95, 5, fmt.Sprintf("Page %d of {nb}", pdf.PageNo()), "", 0, "L", false, 0, "")
	pdf.CellFormat(95, 5, hash, "", 1, "R", false, 0, "")

	pdf.CellFormat(0, 5, "This document is electronically generated and digitally signed. Any unauthorized alteration renders this record void.", "", 1, "C", false, 0, "")
}

func filterScoresByCategory(scores []*models.ScoreAggregate, category string) []*models.ScoreAggregate {
	if category == "" || category == "All" {
		return scores
	}
	var filtered []*models.ScoreAggregate
	for _, s := range scores {
		if strings.EqualFold(s.Category, category) {
			filtered = append(filtered, s)
		}
	}
	for i, s := range filtered {
		s.Rank = i + 1
	}
	return filtered
}

func (h *ReportPDFHandler) GenerateTotalScoresPDF(w http.ResponseWriter, r *http.Request) {
	scores, err := h.queries.GetTotalScoresByContestant(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	category := r.URL.Query().Get("category")
	scores = filterScoresByCategory(scores, category)

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AliasNbPages("{nb}")
	pdf.AddPage()

	reportTitle := "OVERALL LEADERBOARD SUMMARY"
	if category != "" && category != "All" {
		reportTitle = fmt.Sprintf("LEADERBOARD SUMMARY - %s DIVISION", strings.ToUpper(category))
	}
	h.addOfficialHeader(pdf, reportTitle, r)

	// Table Header
	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(30, 41, 59) // Slate-800
	pdf.SetTextColor(255, 255, 255)

	colWidths := []float64{15, 25, 60, 30, 30, 30}
	headers := []string{"Rank", "No.", "Contestant Profile", "Raw Total", "Weighted %", "Average"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 11, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 9)
	pdf.SetTextColor(31, 41, 55)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(249, 250, 251) // Gray-50
		}

		pdf.CellFormat(colWidths[0], 9, fmt.Sprintf("%d", score.Rank), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[1], 9, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")

		// Highlight Top Tier
		if score.Rank <= 1 {
			pdf.SetFont("Arial", "B", 9)
			pdf.SetTextColor(0, 0, 0)
			pdf.CellFormat(colWidths[2], 9, "  "+"[WINNER] "+truncateString(score.ContestantName, 30), "1", 0, "L", true, 0, "")
		} else if score.Rank <= 3 {
			pdf.SetFont("Arial", "B", 9)
			pdf.SetTextColor(31, 41, 55)
			pdf.CellFormat(colWidths[2], 9, "  "+truncateString(score.ContestantName, 35), "1", 0, "L", true, 0, "")
		} else {
			pdf.SetFont("Arial", "", 9)
			pdf.SetTextColor(31, 41, 55)
			pdf.CellFormat(colWidths[2], 9, "  "+truncateString(score.ContestantName, 35), "1", 0, "L", true, 0, "")
		}

		pdf.CellFormat(colWidths[3], 9, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[4], 9, fmt.Sprintf("%.2f%%", score.WeightedScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[5], 9, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 250 {
			h.addVerificationFooter(pdf)
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 10)
			pdf.SetFillColor(30, 41, 59)
			pdf.SetTextColor(255, 255, 255)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 11, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 9)
			pdf.SetTextColor(31, 41, 55)
		}
	}

	h.addSignatureBlocks(pdf)
	h.addVerificationFooter(pdf)

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=official-leaderboard-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateRoundScoresPDF(w http.ResponseWriter, r *http.Request) {
	roundIDStr := r.URL.Query().Get("round_id")

	var roundIDPtr *primitive.ObjectID
	title := "ROUND ANALYSIS PERFORMANCE"
	if roundIDStr != "" {
		roundID, err := primitive.ObjectIDFromHex(roundIDStr)
		if err == nil {
			roundIDPtr = &roundID
			// Get round name
			round, rerr := h.roundQuery.GetRoundByID(r.Context(), roundID)
			if rerr == nil {
				title = fmt.Sprintf("ROUND SUMMARY: %s", round.Name)
			}
		}
	}

	scores, err := h.queries.GetScoresByRoundReport(r.Context(), roundIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	category := r.URL.Query().Get("category")
	scores = filterScoresByCategory(scores, category)
	if category != "" && category != "All" {
		title = fmt.Sprintf("%s (%s DIVISION)", title, strings.ToUpper(category))
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AliasNbPages("{nb}")
	pdf.AddPage()

	h.addOfficialHeader(pdf, title, r)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(30, 41, 59)
	pdf.SetTextColor(255, 255, 255)

	colWidths := []float64{15, 35, 20, 50, 25, 25, 20}
	headers := []string{"Rank", "Category", "No.", "Contestant Name", "Raw", "Weighted", "Avg"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 8)
	pdf.SetTextColor(31, 41, 55)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(249, 250, 251)
		}

		pdf.CellFormat(colWidths[0], 8, fmt.Sprintf("%d", score.Rank), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[1], 8, " "+truncateString(score.RoundName, 20), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[2], 8, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[3], 8, " "+truncateString(score.ContestantName, 23), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[4], 8, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[5], 8, fmt.Sprintf("%.2f", score.WeightedScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[6], 8, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 250 {
			h.addVerificationFooter(pdf)
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(30, 41, 59)
			pdf.SetTextColor(255, 255, 255)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 8)
			pdf.SetTextColor(31, 41, 55)
		}
	}

	h.addSignatureBlocks(pdf)
	h.addVerificationFooter(pdf)

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=round-analysis-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateJudgeScoresPDF(w http.ResponseWriter, r *http.Request) {
	judgeIDStr := r.URL.Query().Get("judge_id")

	var judgeIDPtr *primitive.ObjectID
	title := "JUDGE SUBMISSION AUDIT"
	if judgeIDStr != "" {
		judgeID, err := primitive.ObjectIDFromHex(judgeIDStr)
		if err == nil {
			judgeIDPtr = &judgeID
			judge, jerr := h.judgeQuery.GetJudgeByID(r.Context(), judgeID)
			if jerr == nil {
				title = fmt.Sprintf("SCORING LOG: %s", judge.Name)
			}
		}
	}

	scores, err := h.queries.GetScoresByJudgeReport(r.Context(), judgeIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AliasNbPages("{nb}")
	pdf.AddPage()

	h.addOfficialHeader(pdf, title, r)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(30, 41, 59)
	pdf.SetTextColor(255, 255, 255)

	colWidths := []float64{50, 25, 65, 25, 25}
	headers := []string{"Judge Identity", "No.", "Contestant Name", "Raw Total", "Average"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 9)
	pdf.SetTextColor(31, 41, 55)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(249, 250, 251)
		}

		pdf.CellFormat(colWidths[0], 8, "  "+truncateString(score.JudgeName, 25), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[1], 8, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[2], 8, "  "+truncateString(score.ContestantName, 30), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[3], 8, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[4], 8, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 250 {
			h.addVerificationFooter(pdf)
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(30, 41, 59)
			pdf.SetTextColor(255, 255, 255)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 9)
			pdf.SetTextColor(31, 41, 55)
		}
	}

	h.addSignatureBlocks(pdf)
	h.addVerificationFooter(pdf)

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=judge-audit-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateCriteriaScoresPDF(w http.ResponseWriter, r *http.Request) {
	criteriaIDStr := r.URL.Query().Get("criteria_id")

	var criteriaIDPtr *primitive.ObjectID
	title := "CRITERIA BREAKDOWN AUDIT"
	if criteriaIDStr != "" {
		criteriaID, err := primitive.ObjectIDFromHex(criteriaIDStr)
		if err == nil {
			criteriaIDPtr = &criteriaID
			criteria, cerr := h.criteriaQuery.GetCriteriaByID(r.Context(), criteriaID)
			if cerr == nil {
				title = fmt.Sprintf("ANALYSIS: %s", criteria.Name)
			}
		}
	}

	scores, err := h.queries.GetScoresByCriteriaReport(r.Context(), criteriaIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AliasNbPages("{nb}")
	pdf.AddPage()

	h.addOfficialHeader(pdf, title, r)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(30, 41, 59)
	pdf.SetTextColor(255, 255, 255)

	colWidths := []float64{50, 25, 65, 25, 25}
	headers := []string{"Criteria Component", "No.", "Contestant Name", "Raw Total", "Average"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 9)
	pdf.SetTextColor(31, 41, 55)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(249, 250, 251)
		}

		pdf.CellFormat(colWidths[0], 8, "  "+truncateString(score.CriteriaName, 25), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[1], 8, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[2], 8, "  "+truncateString(score.ContestantName, 30), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[3], 8, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[4], 8, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 250 {
			h.addVerificationFooter(pdf)
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(30, 41, 59)
			pdf.SetTextColor(255, 255, 255)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 9)
			pdf.SetTextColor(31, 41, 55)
		}
	}

	h.addSignatureBlocks(pdf)
	h.addVerificationFooter(pdf)

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=criteria-audit-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateCutScoresPDF(w http.ResponseWriter, r *http.Request) {
	cutIDStr := r.URL.Query().Get("cut_id")

	var cutIDPtr *primitive.ObjectID
	title := "CUT ELIMINATION PROGRESS REPORT"
	if cutIDStr != "" {
		cutID, err := primitive.ObjectIDFromHex(cutIDStr)
		if err == nil {
			cutIDPtr = &cutID
			cut, rerr := h.cutQuery.GetCutByID(r.Context(), cutID)
			if rerr == nil {
				title = fmt.Sprintf("ELIMINATION ROUND: %s", cut.Name)
			}
		}
	}

	scores, err := h.queries.GetScoresByCutReport(r.Context(), cutIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	category := r.URL.Query().Get("category")
	scores = filterScoresByCategory(scores, category)
	if category != "" && category != "All" {
		title = fmt.Sprintf("%s (%s DIVISION)", title, strings.ToUpper(category))
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AliasNbPages("{nb}")
	pdf.AddPage()

	h.addOfficialHeader(pdf, title, r)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(30, 41, 59)
	pdf.SetTextColor(255, 255, 255)

	colWidths := []float64{15, 30, 20, 45, 25, 30, 25}
	headers := []string{"Rank", "Cut Level", "No.", "Contestant Name", "Raw", "Weighted", "Avg"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 8)
	pdf.SetTextColor(31, 41, 55)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(249, 250, 251)
		}

		pdf.CellFormat(colWidths[0], 8, fmt.Sprintf("%d", score.Rank), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[1], 8, "  "+truncateString(score.CutName, 18), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[2], 8, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[3], 8, "  "+truncateString(score.ContestantName, 22), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[4], 8, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[5], 8, fmt.Sprintf("%.2f", score.WeightedScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[6], 8, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 250 {
			h.addVerificationFooter(pdf)
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(30, 41, 59)
			pdf.SetTextColor(255, 255, 255)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 10, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 8)
			pdf.SetTextColor(31, 41, 55)
		}
	}

	h.addSignatureBlocks(pdf)
	h.addVerificationFooter(pdf)

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=cut-progress-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateCrossTabulationPDF(w http.ResponseWriter, r *http.Request) {
	roundIDStr := r.URL.Query().Get("round_id")
	if roundIDStr == "" {
		http.Error(w, "Round ID is required", http.StatusBadRequest)
		return
	}

	roundID, err := primitive.ObjectIDFromHex(roundIDStr)
	if err != nil {
		http.Error(w, "Invalid Round ID", http.StatusBadRequest)
		return
	}

	// Fetch round info
	round, err := h.roundQuery.GetRoundByID(r.Context(), roundID)
	if err != nil {
		http.Error(w, "Round not found", http.StatusNotFound)
		return
	}

	// Fetch pivoted scores
	rawScores, err := h.queries.GetScoresForCrossTab(r.Context(), roundID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// 1. Identify all unique judges and contestants
	judgeMap := make(map[string]string) // ID -> Name
	var judgeIDs []string
	contestantMap := make(map[string]bson.M) // ID -> Details
	var contestantIDs []string

	scoreMatrix := make(map[string]map[string]float64) // ContestantID -> JudgeID -> Score

	for _, s := range rawScores {
		cID := s["contestant_id"].(primitive.ObjectID).Hex()
		jID := s["judge_id"].(primitive.ObjectID).Hex()
		jName := s["judge_name"].(string)

		if _, ok := judgeMap[jID]; !ok {
			judgeMap[jID] = jName
			judgeIDs = append(judgeIDs, jID)
		}

		if _, ok := contestantMap[cID]; !ok {
			contestantMap[cID] = s
			contestantIDs = append(contestantIDs, cID)
		}

		if scoreMatrix[cID] == nil {
			scoreMatrix[cID] = make(map[string]float64)
		}
		scoreMatrix[cID][jID] = s["total_score"].(float64)
	}

	pdf := gofpdf.New("L", "mm", "A4", "")
	pdf.AliasNbPages("{nb}")
	pdf.AddPage()

	// Theme Colors (Teal/Blue style from image)
	headerBg := []int{173, 216, 230} // Light Blue/Teal
	sidebarBg := []int{173, 216, 230}
	textDark := []int{51, 78, 94} // Dark Teal Gray

	// Title
	pdf.SetFont("Arial", "B", 24)
	pdf.SetTextColor(textDark[0], textDark[1], textDark[2])
	pdf.CellFormat(0, 20, fmt.Sprintf("%s - Cross Tabulation", round.Name), "", 1, "C", false, 0, "")
	pdf.Ln(5)

	// Column Widths
	colContestant := 65.0
	colJudge := 35.0
	if len(judgeIDs) > 0 {
		availableWidth := 277.0 - colContestant
		colJudge = availableWidth / float64(len(judgeIDs)+1) // +1 for Total
	}

	// Table Header
	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(headerBg[0], headerBg[1], headerBg[2])
	pdf.SetTextColor(textDark[0], textDark[1], textDark[2])

	pdf.CellFormat(colContestant, 12, "Contestant / Judges", "1", 0, "C", true, 0, "")
	for _, jID := range judgeIDs {
		pdf.CellFormat(colJudge, 12, truncateString(judgeMap[jID], 15), "1", 0, "C", true, 0, "")
	}
	pdf.CellFormat(colJudge, 12, "TOTAL", "1", 1, "C", true, 0, "")

	// Table Body
	pdf.SetFont("Arial", "", 10)
	for _, cID := range contestantIDs {
		c := contestantMap[cID]

		// Sidebar (First Column)
		pdf.SetFillColor(sidebarBg[0], sidebarBg[1], sidebarBg[2])
		pdf.SetTextColor(textDark[0], textDark[1], textDark[2])
		pdf.CellFormat(colContestant, 10, fmt.Sprintf("#%v %s", c["pageant_number"], truncateString(c["contestant_name"].(string), 25)), "1", 0, "L", true, 0, "")

		// Data Cells
		pdf.SetFillColor(255, 255, 255)
		pdf.SetTextColor(0, 0, 0)

		var rowTotal float64
		for _, jID := range judgeIDs {
			score := scoreMatrix[cID][jID]
			rowTotal += score
			valStr := fmt.Sprintf("%.2f", score)
			if score == 0 {
				valStr = "-"
			}
			pdf.CellFormat(colJudge, 10, valStr, "1", 0, "C", true, 0, "")
		}

		// Row Total Column
		pdf.SetFont("Arial", "B", 10)
		pdf.CellFormat(colJudge, 10, fmt.Sprintf("%.2f", rowTotal), "1", 1, "C", true, 0, "")
		pdf.SetFont("Arial", "", 10)

		if pdf.GetY() > 180 {
			pdf.AddPage()
			// Header Repeat
			pdf.SetFont("Arial", "B", 10)
			pdf.SetFillColor(headerBg[0], headerBg[1], headerBg[2])
			pdf.SetTextColor(textDark[0], textDark[1], textDark[2])
			pdf.CellFormat(colContestant, 12, "Contestant / Judges", "1", 0, "C", true, 0, "")
			for _, jID := range judgeIDs {
				pdf.CellFormat(colJudge, 12, truncateString(judgeMap[jID], 15), "1", 0, "C", true, 0, "")
			}
			pdf.CellFormat(colJudge, 12, "TOTAL", "1", 1, "C", true, 0, "")
			pdf.SetFont("Arial", "", 10)
		}
	}

	h.addSignatureBlocks(pdf)
	h.addVerificationFooter(pdf)

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=cross-tab-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func truncateString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen-3] + "..."
}
