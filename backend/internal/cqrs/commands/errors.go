package commands

import "fmt"

// Typed errors let HTTP handlers answer with the right status instead of a blanket 500,
// and carry a message that is safe to show to the person who made the request.

// ValidationError means the request itself is wrong (400).
type ValidationError struct{ Msg string }

// ForbiddenError means the caller may not do this (403).
type ForbiddenError struct{ Msg string }

// ConflictError means the current state of the data refuses the request, such as a locked
// round or a record that other records depend on (409).
type ConflictError struct{ Msg string }

func (e *ValidationError) Error() string { return e.Msg }
func (e *ForbiddenError) Error() string  { return e.Msg }
func (e *ConflictError) Error() string   { return e.Msg }

func invalid(format string, args ...interface{}) error {
	return &ValidationError{Msg: fmt.Sprintf(format, args...)}
}

func forbidden(format string, args ...interface{}) error {
	return &ForbiddenError{Msg: fmt.Sprintf(format, args...)}
}

func conflict(format string, args ...interface{}) error {
	return &ConflictError{Msg: fmt.Sprintf(format, args...)}
}

func plural(n int64, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", n, many)
}
