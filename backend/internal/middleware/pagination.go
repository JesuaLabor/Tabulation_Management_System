package middleware

import (
	"net/http"
	"strconv"
)

type PaginationParams struct {
	Page  int64
	Limit int64
	Skip  int64
}

type PaginatedResponse struct {
	Data  interface{} `json:"data"`
	Total int64       `json:"total"`
	Page  int64       `json:"page"`
	Limit int64       `json:"limit"`
	Pages int64       `json:"pages"`
}

// ParsePagination reads page/limit query params. Defaults: page=1, limit=50.
func ParsePagination(r *http.Request) PaginationParams {
	page, err := strconv.ParseInt(r.URL.Query().Get("page"), 10, 64)
	if err != nil || page < 1 {
		page = 1
	}
	limit, err := strconv.ParseInt(r.URL.Query().Get("limit"), 10, 64)
	if err != nil || limit < 1 || limit > 200 {
		limit = 50
	}
	return PaginationParams{
		Page:  page,
		Limit: limit,
		Skip:  (page - 1) * limit,
	}
}
