package handlers

import (
	"errors"
	"net/http"

	"pageant-tabulation/internal/cqrs/commands"
)

// writeError answers with the status that matches a typed command error, and 500 otherwise.
func writeError(w http.ResponseWriter, err error) {
	var invalid *commands.ValidationError
	var forbidden *commands.ForbiddenError
	var conflict *commands.ConflictError
	var inUse *commands.DivisionInUseError
	switch {
	case errors.As(err, &inUse):
		http.Error(w, err.Error(), http.StatusConflict)
	case errors.As(err, &invalid):
		http.Error(w, err.Error(), http.StatusBadRequest)
	case errors.As(err, &forbidden):
		http.Error(w, err.Error(), http.StatusForbidden)
	case errors.As(err, &conflict):
		http.Error(w, err.Error(), http.StatusConflict)
	default:
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}
