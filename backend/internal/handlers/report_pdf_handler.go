package handlers

import (
	"fmt"
	"net/http"
	"time"

	"pageant-tabulation/internal/cqrs/queries"

	"github.com/jung-kurt/gofpdf"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type ReportPDFHandler struct {
	queries *queries.ScoreQueryHandler
}

func NewReportPDFHandler(qry *queries.ScoreQueryHandler) *ReportPDFHandler {
	return &ReportPDFHandler{
		queries: qry,
	}
}

func (h *ReportPDFHandler) GenerateTotalScoresPDF(w http.ResponseWriter, r *http.Request) {
	scores, err := h.queries.GetTotalScoresByContestant(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 18)
	pdf.CellFormat(190, 10, "Pageant Tabulation System", "", 1, "C", false, 0, "")
	pdf.SetFont("Arial", "B", 14)
	pdf.CellFormat(190, 8, "Total Scores Report", "", 1, "C", false, 0, "")
	pdf.Ln(3)

	// Metadata
	pdf.SetFont("Arial", "", 10)
	pdf.CellFormat(190, 6, fmt.Sprintf("Generated: %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	pdf.Ln(5)

	// Table Header
	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(220, 220, 220)

	colWidths := []float64{15, 25, 60, 30, 30, 30}
	headers := []string{"Rank", "No.", "Name", "Total", "Weighted", "Average"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 9)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(245, 245, 245)
		}

		pdf.CellFormat(colWidths[0], 7, fmt.Sprintf("%d", score.Rank), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[1], 7, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[2], 7, truncateString(score.ContestantName, 35), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[3], 7, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[4], 7, fmt.Sprintf("%.2f", score.WeightedScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[5], 7, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		// Add page if needed
		if pdf.GetY() > 270 {
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 10)
			pdf.SetFillColor(220, 220, 220)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 9)
		}
	}

	// Footer
	pdf.SetY(-15)
	pdf.SetFont("Arial", "I", 8)
	pdf.CellFormat(190, 10, fmt.Sprintf("Page %d - Total Contestants: %d", pdf.PageNo(), len(scores)), "", 0, "C", false, 0, "")

	// Send PDF
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=total-scores-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateRoundScoresPDF(w http.ResponseWriter, r *http.Request) {
	roundIDStr := r.URL.Query().Get("round_id")

	var roundIDPtr *primitive.ObjectID
	if roundIDStr != "" {
		roundID, err := primitive.ObjectIDFromHex(roundIDStr)
		if err != nil {
			http.Error(w, "Invalid round ID", http.StatusBadRequest)
			return
		}
		roundIDPtr = &roundID
	}

	scores, err := h.queries.GetScoresByRoundReport(r.Context(), roundIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 18)
	pdf.CellFormat(190, 10, "Pageant Tabulation System", "", 1, "C", false, 0, "")
	pdf.SetFont("Arial", "B", 14)
	pdf.CellFormat(190, 8, "Round Scores Report", "", 1, "C", false, 0, "")
	pdf.Ln(3)

	// Metadata
	pdf.SetFont("Arial", "", 10)
	pdf.CellFormat(190, 6, fmt.Sprintf("Generated: %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	if roundIDStr != "" {
		pdf.CellFormat(190, 6, fmt.Sprintf("Filtered by Round ID: %s", roundIDStr), "", 1, "C", false, 0, "")
	}
	pdf.Ln(5)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(220, 220, 220)

	colWidths := []float64{15, 35, 20, 50, 25, 25, 20}
	headers := []string{"Rank", "Round", "No.", "Name", "Total", "Weighted", "Avg"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 8)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(245, 245, 245)
		}

		pdf.CellFormat(colWidths[0], 7, fmt.Sprintf("%d", score.Rank), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[1], 7, truncateString(score.RoundName, 20), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[2], 7, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[3], 7, truncateString(score.ContestantName, 25), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[4], 7, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[5], 7, fmt.Sprintf("%.2f", score.WeightedScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[6], 7, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 270 {
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(220, 220, 220)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 8)
		}
	}

	// Footer
	pdf.SetY(-15)
	pdf.SetFont("Arial", "I", 8)
	pdf.CellFormat(190, 10, fmt.Sprintf("Page %d", pdf.PageNo()), "", 0, "C", false, 0, "")

	// Send PDF
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=round-scores-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateJudgeScoresPDF(w http.ResponseWriter, r *http.Request) {
	judgeIDStr := r.URL.Query().Get("judge_id")

	var judgeIDPtr *primitive.ObjectID
	if judgeIDStr != "" {
		judgeID, err := primitive.ObjectIDFromHex(judgeIDStr)
		if err != nil {
			http.Error(w, "Invalid judge ID", http.StatusBadRequest)
			return
		}
		judgeIDPtr = &judgeID
	}

	scores, err := h.queries.GetScoresByJudgeReport(r.Context(), judgeIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 18)
	pdf.CellFormat(190, 10, "Pageant Tabulation System", "", 1, "C", false, 0, "")
	pdf.SetFont("Arial", "B", 14)
	pdf.CellFormat(190, 8, "Judge Scores Report", "", 1, "C", false, 0, "")
	pdf.Ln(3)

	// Metadata
	pdf.SetFont("Arial", "", 10)
	pdf.CellFormat(190, 6, fmt.Sprintf("Generated: %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	pdf.Ln(5)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(220, 220, 220)

	colWidths := []float64{50, 25, 65, 25, 25}
	headers := []string{"Judge", "No.", "Contestant", "Total", "Average"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 9)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(245, 245, 245)
		}

		pdf.CellFormat(colWidths[0], 7, truncateString(score.JudgeName, 25), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[1], 7, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[2], 7, truncateString(score.ContestantName, 30), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[3], 7, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[4], 7, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 270 {
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(220, 220, 220)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 9)
		}
	}

	// Footer
	pdf.SetY(-15)
	pdf.SetFont("Arial", "I", 8)
	pdf.CellFormat(190, 10, fmt.Sprintf("Page %d", pdf.PageNo()), "", 0, "C", false, 0, "")

	// Send PDF
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=judge-scores-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateCriteriaScoresPDF(w http.ResponseWriter, r *http.Request) {
	criteriaIDStr := r.URL.Query().Get("criteria_id")

	var criteriaIDPtr *primitive.ObjectID
	if criteriaIDStr != "" {
		criteriaID, err := primitive.ObjectIDFromHex(criteriaIDStr)
		if err != nil {
			http.Error(w, "Invalid criteria ID", http.StatusBadRequest)
			return
		}
		criteriaIDPtr = &criteriaID
	}

	scores, err := h.queries.GetScoresByCriteriaReport(r.Context(), criteriaIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 18)
	pdf.CellFormat(190, 10, "Pageant Tabulation System", "", 1, "C", false, 0, "")
	pdf.SetFont("Arial", "B", 14)
	pdf.CellFormat(190, 8, "Criteria Scores Report", "", 1, "C", false, 0, "")
	pdf.Ln(3)

	// Metadata
	pdf.SetFont("Arial", "", 10)
	pdf.CellFormat(190, 6, fmt.Sprintf("Generated: %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	pdf.Ln(5)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(220, 220, 220)

	colWidths := []float64{50, 25, 65, 25, 25}
	headers := []string{"Criteria", "No.", "Contestant", "Total", "Average"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 9)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(245, 245, 245)
		}

		pdf.CellFormat(colWidths[0], 7, truncateString(score.CriteriaName, 25), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[1], 7, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[2], 7, truncateString(score.ContestantName, 30), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[3], 7, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[4], 7, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 270 {
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(220, 220, 220)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 9)
		}
	}

	// Footer
	pdf.SetY(-15)
	pdf.SetFont("Arial", "I", 8)
	pdf.CellFormat(190, 10, fmt.Sprintf("Page %d", pdf.PageNo()), "", 0, "C", false, 0, "")

	// Send PDF
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=criteria-scores-%s.pdf", time.Now().Format("2006-01-02")))
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (h *ReportPDFHandler) GenerateCutScoresPDF(w http.ResponseWriter, r *http.Request) {
	cutIDStr := r.URL.Query().Get("cut_id")

	var cutIDPtr *primitive.ObjectID
	if cutIDStr != "" {
		cutID, err := primitive.ObjectIDFromHex(cutIDStr)
		if err != nil {
			http.Error(w, "Invalid cut ID", http.StatusBadRequest)
			return
		}
		cutIDPtr = &cutID
	}

	scores, err := h.queries.GetScoresByCutReport(r.Context(), cutIDPtr)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 18)
	pdf.CellFormat(190, 10, "Pageant Tabulation System", "", 1, "C", false, 0, "")
	pdf.SetFont("Arial", "B", 14)
	pdf.CellFormat(190, 8, "Cut Scores Report", "", 1, "C", false, 0, "")
	pdf.Ln(3)

	// Metadata
	pdf.SetFont("Arial", "", 10)
	pdf.CellFormat(190, 6, fmt.Sprintf("Generated: %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	if cutIDStr != "" {
		pdf.CellFormat(190, 6, fmt.Sprintf("Filtered by Cut ID: %s", cutIDStr), "", 1, "C", false, 0, "")
	}
	pdf.Ln(5)

	// Table Header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(220, 220, 220)

	colWidths := []float64{15, 30, 20, 45, 25, 30, 25}
	headers := []string{"Rank", "Cut", "No.", "Name", "Total", "Weighted", "Avg"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table Content
	pdf.SetFont("Arial", "", 8)
	for i, score := range scores {
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(245, 245, 245)
		}

		pdf.CellFormat(colWidths[0], 7, fmt.Sprintf("%d", score.Rank), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[1], 7, truncateString(score.CutName, 18), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[2], 7, fmt.Sprintf("%d", score.PageantNumber), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[3], 7, truncateString(score.ContestantName, 22), "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[4], 7, fmt.Sprintf("%.2f", score.TotalScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[5], 7, fmt.Sprintf("%.2f", score.WeightedScore), "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[6], 7, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
		pdf.Ln(-1)

		if pdf.GetY() > 270 {
			pdf.AddPage()
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(220, 220, 220)
			for i, header := range headers {
				pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
			}
			pdf.Ln(-1)
			pdf.SetFont("Arial", "", 8)
		}
	}

	// Footer
	pdf.SetY(-15)
	pdf.SetFont("Arial", "I", 8)
	pdf.CellFormat(190, 10, fmt.Sprintf("Page %d", pdf.PageNo()), "", 0, "C", false, 0, "")

	// Send PDF
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=cut-scores-%s.pdf", time.Now().Format("2006-01-02")))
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
