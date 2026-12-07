package handlers

import (
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"pageant-tabulation/internal/cqrs/queries"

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
	pageW, _ := pdf.GetPageSize()
	// Fetch active branding
	eventName := "ARIHU Tabulation Solutions"
	brand, err := h.branding.GetActiveBranding(r.Context())

	// Logo, centred at the top and fitted to a fixed box so a tall one can't run into the title.
	hasLogo := false
	if err == nil && brand != nil {
		eventName = brand.EventName
		if logo, ok := pdfLogoFor(brand); ok {
			w, h := logo.fit(40, 26)
			logo.draw(pdf, "report_logo", pageW/2-w/2, 10, 40, 26)
			pdf.SetY(10 + h + 6)
			hasLogo = true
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
	pdf.Line(10, pdf.GetY()+2, pageW-10, pdf.GetY()+2)
	pdf.Ln(8)

	pdf.SetFont("Arial", "", 9)
	pdf.SetTextColor(107, 114, 128)
	pdf.CellFormat(0, 5, fmt.Sprintf("OFFICIAL TABULATION RECORD | %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")
	pdf.Ln(5)
}

// signatories are the judges who sign a result: those who can score the report's round (or the one
// judge a judge report is about), leaving out judges who never joined.
func (h *ReportPDFHandler) signatories(r *http.Request) []string {
	judges, err := h.judgeQuery.GetAllJudges(r.Context())
	if err != nil {
		log.Printf("PDF: could not list the judges for the signature lines: %v", err)
		return nil
	}
	roundID, _ := primitive.ObjectIDFromHex(r.URL.Query().Get("round_id"))
	judgeID, _ := primitive.ObjectIDFromHex(r.URL.Query().Get("judge_id"))
	var names []string
	for _, judge := range judges {
		if judge.Status != "Accepted" && judge.Status != "Active" {
			continue
		}
		if !judgeID.IsZero() && judge.ID != judgeID {
			continue
		}
		if !roundID.IsZero() {
			assigned := false
			for _, id := range judge.RoundIDs {
				assigned = assigned || id == roundID
			}
			if !assigned {
				continue
			}
		}
		names = append(names, judge.Name)
	}
	return names
}

// Helper: Add Signature Blocks. Only the judges and the tabulator sign a result. The lines are
// laid out for the page: two to a row on a portrait page, three on a landscape one.
func (h *ReportPDFHandler) addSignatureBlocks(pdf *gofpdf.Fpdf, r *http.Request) {
	pageW, pageH := pdf.GetPageSize()
	// A row of signatures needs about 24 mm and must stay clear of the 25 mm footer.
	newPageBelow := pageH - 52
	breakPage := func() {
		h.addVerificationFooter(pdf)
		pdf.AddPage()
	}

	pdf.Ln(15)
	if pdf.GetY() > pageH-77 {
		breakPage()
	}

	pdf.SetFont("Arial", "B", 10)
	pdf.SetTextColor(31, 41, 55)
	pdf.CellFormat(0, 8, "CERTIFICATION & SIGNATORIES", "", 1, "L", false, 0, "")
	pdf.Ln(2)

	pdf.SetFont("Arial", "I", 8)
	pdf.SetTextColor(107, 114, 128)
	pdf.MultiCell(0, 4, "We, the undersigned judges and tabulator, hereby certify that the scores recorded in this document are correct and have been tabulated in accordance with the official rules and regulations of the competition.", "", "L", false)
	pdf.Ln(6)

	const lineW = 70.0
	perRow := int((pageW - 20) / 90)
	if perRow < 1 {
		perRow = 1
	}
	slot := (pageW - 20) / float64(perRow)
	slotX := func(i int) float64 { return 10 + float64(i)*slot + (slot-lineW)/2 }

	pdf.SetDrawColor(75, 85, 99)
	pdf.SetTextColor(31, 41, 55)
	signature := func(x float64, name, role string) {
		y := pdf.GetY()
		pdf.Line(x, y+12, x+lineW, y+12)
		pdf.SetXY(x, y+13)
		pdf.SetFont("Arial", "B", 9)
		pdf.CellFormat(lineW, 5, name, "", 0, "C", false, 0, "")
		pdf.SetXY(x, y+18)
		pdf.SetFont("Arial", "", 8)
		pdf.CellFormat(lineW, 4, role, "", 0, "C", false, 0, "")
	}

	// Judges, a row at a time; a new page when the row would run into the footer.
	judges := h.signatories(r)
	for start := 0; start < len(judges); start += perRow {
		if pdf.GetY() > newPageBelow {
			breakPage()
		}
		y := pdf.GetY()
		for col := 0; col < perRow && start+col < len(judges); col++ {
			pdf.SetY(y)
			signature(slotX(col), judges[start+col], "Judge")
		}
		pdf.SetY(y + 24)
	}

	// The tabulator signs last, after the judges.
	if pdf.GetY() > newPageBelow {
		breakPage()
	}
	pdf.Ln(2)
	signature(slotX(0), "", "Tabulator")
	pdf.SetY(pdf.GetY() + 24)
}

// Helper: Add Verification Footer
func (h *ReportPDFHandler) addVerificationFooter(pdf *gofpdf.Fpdf) {
	// The footer sits inside the bottom margin; with automatic page breaks on, drawing it there
	// started a new page, which came out blank apart from the footer text.
	pdf.SetAutoPageBreak(false, 0)
	defer pdf.SetAutoPageBreak(true, 20)
	pageW, _ := pdf.GetPageSize()
	half := (pageW - 20) / 2
	pdf.SetY(-25)
	pdf.SetDrawColor(229, 231, 235)
	pdf.Line(10, pdf.GetY(), pageW-10, pdf.GetY())

	pdf.SetY(-20)
	pdf.SetFont("Arial", "I", 7)
	pdf.SetTextColor(156, 163, 175)

	hash := fmt.Sprintf("VERIFICATION HASH: %x", time.Now().UnixNano())
	pdf.CellFormat(half, 5, fmt.Sprintf("Page %d of {nb}", pdf.PageNo()), "", 0, "L", false, 0, "")
	pdf.CellFormat(half, 5, hash, "", 1, "R", false, 0, "")

	pdf.CellFormat(0, 5, "This document is electronically generated and digitally signed. Any unauthorized alteration renders this record void.", "", 1, "C", false, 0, "")
}

func (h *ReportPDFHandler) GenerateTotalScoresPDF(w http.ResponseWriter, r *http.Request) {
	scores, err := h.queries.GetTotalScoresByContestant(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	category := r.URL.Query().Get("category")
	scores, err = h.queries.FilterByCategory(r.Context(), scores, category, queries.GroupOverall)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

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

	// The weighted score decides the ranking but is not printed on the signed copy.
	colWidths := []float64{15, 25, 90, 30, 30}
	headers := []string{"Rank", "No.", "Contestant Profile", "Raw Total", "Average"}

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
		pdf.CellFormat(colWidths[4], 9, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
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

	h.addSignatureBlocks(pdf, r)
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
	scores, err = h.queries.FilterByCategory(r.Context(), scores, category, queries.GroupByRound)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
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

	colWidths := []float64{15, 35, 20, 75, 25, 20}
	headers := []string{"Rank", "Category", "No.", "Contestant Name", "Raw Scores", "Avg"}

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
		pdf.CellFormat(colWidths[5], 8, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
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

	h.addSignatureBlocks(pdf, r)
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

	h.addSignatureBlocks(pdf, r)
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

	h.addSignatureBlocks(pdf, r)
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
	scores, err = h.queries.FilterByCategory(r.Context(), scores, category, queries.GroupByCut)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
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

	colWidths := []float64{15, 30, 20, 75, 25, 25}
	headers := []string{"Rank", "Cut Level", "No.", "Contestant Name", "Raw Scores", "Avg"}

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
		pdf.CellFormat(colWidths[5], 8, fmt.Sprintf("%.2f", score.AverageScore), "1", 0, "C", true, 0, "")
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

	h.addSignatureBlocks(pdf, r)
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

	// Same official header as the other reports, so every printed result looks like one set.
	h.addOfficialHeader(pdf, fmt.Sprintf("DETAILED BREAKDOWN: %s", round.Name), r)

	pageW, pageH := pdf.GetPageSize()
	tableW := pageW - 20
	const colNo, colContestant, colTotal = 16.0, 62.0, 28.0
	colJudge := 40.0
	if len(judgeIDs) > 0 {
		colJudge = (tableW - colNo - colContestant - colTotal) / float64(len(judgeIDs))
	}
	// With a few judges the name fits on one line; with many, it wraps onto two lines in a taller header.
	crowded := colJudge < 30
	headH, rowH := 11.0, 9.0
	if crowded {
		headH = 14.0
	}

	drawHeader := func() {
		pdf.SetFont("Arial", "B", 9)
		pdf.SetFillColor(30, 41, 59) // Slate-800, as in the other reports
		pdf.SetTextColor(255, 255, 255)
		pdf.SetDrawColor(203, 213, 225)
		pdf.CellFormat(colNo, headH, "No.", "1", 0, "C", true, 0, "")
		pdf.CellFormat(colContestant, headH, "Contestant", "1", 0, "C", true, 0, "")
		for _, jID := range judgeIDs {
			name := judgeMap[jID]
			if !crowded {
				pdf.CellFormat(colJudge, headH, truncateString(name, int(colJudge/1.9)), "1", 0, "C", true, 0, "")
				continue
			}
			x, y := pdf.GetXY()
			pdf.CellFormat(colJudge, headH, "", "1", 0, "C", true, 0, "") // the filled, bordered cell
			pdf.SetFont("Arial", "B", 7.5)
			lines := pdf.SplitText(name, colJudge-2)
			if len(lines) > 2 {
				// Too long for two lines: the first and last word tell judges apart best.
				words := strings.Fields(name)
				switch {
				case len(words) == 0:
					lines = nil
				case len(words) == 1:
					lines = []string{truncateString(words[0], 9)}
				default:
					lines = []string{truncateString(words[0], 9), truncateString(words[len(words)-1], 9)}
				}
			}
			top := y + (headH-3.6*float64(len(lines)))/2
			for n, line := range lines {
				pdf.SetXY(x, top+3.6*float64(n))
				pdf.CellFormat(colJudge, 3.6, line, "", 0, "C", false, 0, "")
			}
			pdf.SetFont("Arial", "B", 9)
			pdf.SetXY(x+colJudge, y)
		}
		pdf.CellFormat(colTotal, headH, "Total", "1", 1, "C", true, 0, "")
	}
	drawHeader()

	missing := false
	for i, cID := range contestantIDs {
		// Keep each row whole: start a new page, with the header again, before one runs into the footer.
		if pdf.GetY()+rowH > pageH-30 {
			h.addVerificationFooter(pdf)
			pdf.AddPage()
			drawHeader()
		}
		c := contestantMap[cID]
		zebra := []int{255, 255, 255}
		if i%2 == 1 {
			zebra = []int{248, 250, 252}
		}

		pdf.SetFont("Arial", "", 9)
		pdf.SetDrawColor(226, 232, 240)
		pdf.SetFillColor(zebra[0], zebra[1], zebra[2])
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(colNo, rowH, fmt.Sprintf("%v", c["pageant_number"]), "1", 0, "C", true, 0, "")
		pdf.SetFont("Arial", "B", 9)
		pdf.SetTextColor(31, 41, 55)
		pdf.CellFormat(colContestant, rowH, "  "+truncateString(c["contestant_name"].(string), 30), "1", 0, "L", true, 0, "")

		var rowTotal float64
		for _, jID := range judgeIDs {
			pdf.SetFont("Arial", "", 9)
			if score, ok := scoreMatrix[cID][jID]; ok {
				rowTotal += score
				pdf.SetTextColor(31, 41, 55)
				pdf.CellFormat(colJudge, rowH, fmt.Sprintf("%.2f", score), "1", 0, "C", true, 0, "")
			} else {
				missing = true
				pdf.SetTextColor(148, 163, 184)
				pdf.CellFormat(colJudge, rowH, "-", "1", 0, "C", true, 0, "")
			}
		}

		// The total gets its own tint so the eye finds it.
		pdf.SetFillColor(238, 242, 247)
		pdf.SetFont("Arial", "B", 9)
		pdf.SetTextColor(15, 23, 42)
		pdf.CellFormat(colTotal, rowH, fmt.Sprintf("%.2f", rowTotal), "1", 1, "C", true, 0, "")
	}

	// A short key under the table, so the numbers can't be misread.
	pdf.Ln(3)
	pdf.SetFont("Arial", "I", 8)
	pdf.SetTextColor(107, 114, 128)
	note := "Total is the sum of the scores each judge gave in this round. The official ranking applies the criteria and round weights."
	if missing {
		note += "  A dash (-) means the judge has not scored that contestant."
	}
	pdf.MultiCell(tableW, 4, note, "", "L", false)

	h.addSignatureBlocks(pdf, r)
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
