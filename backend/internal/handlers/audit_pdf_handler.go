package handlers

import (
	"fmt"
	"net/http"
	"time"

	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"

	"github.com/jung-kurt/gofpdf"
)

type AuditPDFHandler struct {
	queries *queries.AuditQueryHandler
}

func NewAuditPDFHandler(qry *queries.AuditQueryHandler) *AuditPDFHandler {
	return &AuditPDFHandler{
		queries: qry,
	}
}

func (h *AuditPDFHandler) GenerateAuditPDF(w http.ResponseWriter, r *http.Request) {
	// Get filter parameters
	entityType := r.URL.Query().Get("entity_type")
	entityID := r.URL.Query().Get("entity_id")

	// Fetch audit logs
	var logs []*models.AuditLog
	var err error

	if entityType != "" || entityID != "" {
		logs, err = h.queries.GetAuditLogsByEntity(r.Context(), entityType, entityID)
	} else {
		logs, err = h.queries.GetAllAuditLogs(r.Context())
	}

	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Generate PDF
	pdf := gofpdf.New("L", "mm", "A4", "") // Landscape orientation
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 16)
	pdf.CellFormat(277, 10, "Audit Trail Report", "", 1, "C", false, 0, "")
	pdf.Ln(5)

	// Report metadata
	pdf.SetFont("Arial", "", 10)
	pdf.CellFormat(277, 6, fmt.Sprintf("Generated: %s", time.Now().Format("January 2, 2006 15:04:05")), "", 1, "C", false, 0, "")

	if entityType != "" {
		pdf.CellFormat(277, 6, fmt.Sprintf("Filtered by Entity Type: %s", entityType), "", 1, "C", false, 0, "")
	}
	if entityID != "" {
		pdf.CellFormat(277, 6, fmt.Sprintf("Filtered by Entity ID: %s", entityID), "", 1, "C", false, 0, "")
	}

	pdf.Ln(5)

	// Table header
	pdf.SetFont("Arial", "B", 9)
	pdf.SetFillColor(240, 240, 240)

	// Column widths
	colWidths := []float64{35, 28, 22, 22, 60, 110}
	headers := []string{"Timestamp", "Entity Type", "Action", "User Type", "Entity ID", "Changes"}

	for i, header := range headers {
		pdf.CellFormat(colWidths[i], 8, header, "1", 0, "C", true, 0, "")
	}
	pdf.Ln(-1)

	// Table content
	pdf.SetFont("Arial", "", 8)

	for i, log := range logs {
		// Alternate row colors
		if i%2 == 0 {
			pdf.SetFillColor(255, 255, 255)
		} else {
			pdf.SetFillColor(250, 250, 250)
		}

		// Format timestamp
		timestamp := log.Timestamp.Format("2006-01-02 15:04")

		// Format changes
		changes := formatChangesForPDF(log.Changes)

		rowHeight := 7.0

		// Print cells
		pdf.CellFormat(colWidths[0], rowHeight, timestamp, "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[1], rowHeight, log.EntityType, "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[2], rowHeight, log.Action, "1", 0, "C", true, 0, "")
		pdf.CellFormat(colWidths[3], rowHeight, log.UserType, "1", 0, "C", true, 0, "")
		entityIDStr := log.EntityID.Hex()
		if len(entityIDStr) > 30 {
			entityIDStr = entityIDStr[:27] + "..."
		}
		pdf.CellFormat(colWidths[4], rowHeight, entityIDStr, "1", 0, "L", true, 0, "")
		pdf.CellFormat(colWidths[5], rowHeight, changes, "1", 0, "L", true, 0, "")
		pdf.Ln(-1)

		// Add new page if needed
		if pdf.GetY() > 180 {
			pdf.AddPage()
			// Re-print header on new page
			pdf.SetFont("Arial", "B", 9)
			pdf.SetFillColor(240, 240, 240)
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
	pdf.CellFormat(277, 10, fmt.Sprintf("Total Records: %d", len(logs)), "", 0, "C", false, 0, "")

	// Set headers for PDF download
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=audit-trail-%s.pdf", time.Now().Format("2006-01-02")))

	// Output PDF to response
	err = pdf.Output(w)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
}

func formatChangesForPDF(changes map[string]string) string {
	if len(changes) == 0 {
		return "N/A"
	}

	result := ""
	for key, value := range changes {
		if result != "" {
			result += "; "
		}
		result += fmt.Sprintf("%s: %s", key, value)
	}
	if len(result) <= 80 {
		return result
	}
	return result[:77] + "..."
}

