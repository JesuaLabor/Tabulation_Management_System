package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestClientIPTrustsForwardedHeadersOnlyFromAProxy(t *testing.T) {
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("X-Forwarded-For", "192.168.1.50, 10.0.0.1")

	req.RemoteAddr = "127.0.0.1:5000" // the dev server's proxy
	if got := ClientIP(req, false); got != "192.168.1.50" {
		t.Errorf("via local proxy = %q", got)
	}
	req.RemoteAddr = "192.168.1.77:5000" // a phone talking to the API directly
	if got := ClientIP(req, false); got != "192.168.1.77" {
		t.Errorf("direct client forged its address: %q", got)
	}
	if got := ClientIP(req, true); got != "192.168.1.50" {
		t.Errorf("behind trusted proxy = %q", got)
	}
	req.RemoteAddr = "[::1]:5000"
	req.Header.Set("X-Forwarded-For", "::ffff:192.168.1.60")
	if got := ClientIP(req, false); got != "192.168.1.60" {
		t.Errorf("IPv4-mapped address = %q", got)
	}
}

func TestFailureLimiterCountsOnlyFailuresAndForgets(t *testing.T) {
	now := time.Unix(0, 0)
	limiter := NewFailureLimiter(3, time.Minute, false)
	limiter.now = func() time.Time { return now }

	status := http.StatusUnauthorized
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(status) }))
	call := func() int {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/", nil)
		req.RemoteAddr = "192.168.1.9:1234"
		handler.ServeHTTP(rec, req)
		return rec.Code
	}

	status = http.StatusOK
	for i := 0; i < 10; i++ {
		call() // successes never count
	}
	status = http.StatusUnauthorized
	for i := 0; i < 3; i++ {
		if code := call(); code != http.StatusUnauthorized {
			t.Fatalf("failure %d answered %d", i+1, code)
		}
	}
	if code := call(); code != http.StatusTooManyRequests {
		t.Fatalf("4th attempt answered %d, want 429", code)
	}
	now = now.Add(61 * time.Second)
	if code := call(); code != http.StatusUnauthorized {
		t.Fatalf("after the window answered %d", code)
	}
}
