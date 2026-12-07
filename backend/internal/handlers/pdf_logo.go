package handlers

import (
	"bytes"
	"encoding/base64"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"pageant-tabulation/internal/domain/models"

	"github.com/jung-kurt/gofpdf"
)

// pdfLogo is a logo the PDF library can embed.
type pdfLogo struct {
	data          []byte
	format        string // "png", "jpeg" or "gif"
	width, height int
}

var logoClient = &http.Client{Timeout: 5 * time.Second}

// logoBytes reads a logo given as a data URL or a link.
func logoBytes(logo string) []byte {
	switch {
	case strings.HasPrefix(logo, "data:image/"):
		parts := strings.SplitN(logo, ",", 2)
		if len(parts) != 2 || !strings.Contains(parts[0], ";base64") {
			return nil
		}
		data, err := base64.StdEncoding.DecodeString(parts[1])
		if err != nil {
			return nil
		}
		return data
	case strings.HasPrefix(logo, "http"):
		resp, err := logoClient.Get(logo)
		if err != nil {
			return nil
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, 5<<20))
		if err != nil {
			return nil
		}
		return data
	}
	return nil
}

// pdfLogoFor picks the logo for a report: the report logo if one was uploaded, otherwise the
// event logo. The PDF library embeds only PNG, JPEG and GIF, and one unsupported image (an SVG
// logo, say) would make the whole PDF fail, so a logo that isn't one of those is skipped.
func pdfLogoFor(brand *models.BrandingConfig) (pdfLogo, bool) {
	if brand == nil {
		return pdfLogo{}, false
	}
	for _, candidate := range []string{brand.ReportLogo, brand.EventLogo} {
		if candidate == "" {
			continue
		}
		data := logoBytes(candidate)
		if data == nil {
			continue
		}
		cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width == 0 || cfg.Height == 0 {
			log.Printf("PDF: skipping a logo that is not a PNG, JPEG or GIF image (%.30s)", candidate)
			continue
		}
		return pdfLogo{data: data, format: format, width: cfg.Width, height: cfg.Height}, true
	}
	return pdfLogo{}, false
}

// fit scales the logo to the largest size inside maxW x maxH millimetres, keeping its proportions.
func (l pdfLogo) fit(maxW, maxH float64) (w, h float64) {
	w = maxW
	h = w * float64(l.height) / float64(l.width)
	if h > maxH {
		h = maxH
		w = h * float64(l.width) / float64(l.height)
	}
	return w, h
}

// draw puts the logo on the page with its top-left corner at (x, y) and returns its size.
func (l pdfLogo) draw(pdf *gofpdf.Fpdf, name string, x, y, maxW, maxH float64) (w, h float64) {
	w, h = l.fit(maxW, maxH)
	pdf.RegisterImageOptionsReader(name, gofpdf.ImageOptions{ImageType: l.format}, bytes.NewReader(l.data))
	pdf.ImageOptions(name, x, y, w, h, false, gofpdf.ImageOptions{ImageType: l.format}, 0, "")
	return w, h
}
