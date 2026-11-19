package middleware

import (
	"fmt"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// FailureLimiter blocks a client after too many failed sign-in attempts within a window. Only
// failures (401 responses) count, so people who sign in correctly are never slowed down, and a
// blocked client is let back in as soon as its oldest failure leaves the window.
type FailureLimiter struct {
	max        int
	window     time.Duration
	trustProxy bool
	now        func() time.Time

	mu       sync.Mutex
	failures map[string][]time.Time
}

func NewFailureLimiter(max int, window time.Duration, trustProxy bool) *FailureLimiter {
	return &FailureLimiter{
		max:        max,
		window:     window,
		trustProxy: trustProxy,
		now:        time.Now,
		failures:   map[string][]time.Time{},
	}
}

// Middleware wraps a handler (or a router with Use) with the limit.
func (l *FailureLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodOptions {
			next.ServeHTTP(w, r)
			return
		}
		client := ClientIP(r, l.trustProxy)
		if wait := l.blockedFor(client); wait > 0 {
			w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
			http.Error(w, fmt.Sprintf("Too many failed sign-in attempts. Try again in %s.", humanWait(wait)), http.StatusTooManyRequests)
			return
		}
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(recorder, r)
		if recorder.status == http.StatusUnauthorized {
			l.recordFailure(client)
		}
	})
}

// Wrap is Middleware for a single handler function.
func (l *FailureLimiter) Wrap(next http.HandlerFunc) http.Handler {
	return l.Middleware(next)
}

func (l *FailureLimiter) recent(client string, now time.Time) []time.Time {
	kept := l.failures[client][:0]
	for _, t := range l.failures[client] {
		if now.Sub(t) < l.window {
			kept = append(kept, t)
		}
	}
	if len(kept) == 0 {
		delete(l.failures, client)
		return nil
	}
	l.failures[client] = kept
	return kept
}

func (l *FailureLimiter) blockedFor(client string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	recent := l.recent(client, now)
	if len(recent) < l.max {
		return 0
	}
	return recent[len(recent)-l.max].Add(l.window).Sub(now)
}

func (l *FailureLimiter) recordFailure(client string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.failures[client] = append(l.recent(client, now), now)
	// Forget idle clients so the map cannot grow without bound.
	if len(l.failures) > 10000 {
		for c := range l.failures {
			l.recent(c, now)
		}
	}
}

func humanWait(d time.Duration) string {
	if d < time.Minute {
		return "a minute"
	}
	minutes := int(math.Ceil(d.Minutes()))
	if minutes == 1 {
		return "1 minute"
	}
	return fmt.Sprintf("%d minutes", minutes)
}

// ClientIP returns the address of the device making the request. Forwarded headers are only
// believed when the request comes through a proxy on this machine (the dev server) or when
// trustProxy is set for a known reverse proxy; anyone else could forge them.
func ClientIP(r *http.Request, trustProxy bool) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	if trustProxy || (ip != nil && ip.IsLoopback()) {
		if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
			if first := strings.TrimSpace(strings.Split(forwarded, ",")[0]); first != "" {
				return plainIP(first)
			}
		}
		if real := strings.TrimSpace(r.Header.Get("X-Real-IP")); real != "" {
			return plainIP(real)
		}
	}
	return plainIP(host)
}

// plainIP writes IPv4 addresses that arrive in IPv6 form ("::ffff:192.168.1.5") the usual way.
func plainIP(addr string) string {
	if ip := net.ParseIP(addr); ip != nil {
		if v4 := ip.To4(); v4 != nil {
			return v4.String()
		}
		return ip.String()
	}
	return addr
}

type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (s *statusRecorder) WriteHeader(code int) {
	if !s.wroteHeader {
		s.status = code
		s.wroteHeader = true
	}
	s.ResponseWriter.WriteHeader(code)
}

func (s *statusRecorder) Write(b []byte) (int, error) {
	if !s.wroteHeader {
		s.wroteHeader = true
	}
	return s.ResponseWriter.Write(b)
}

func (s *statusRecorder) Unwrap() http.ResponseWriter {
	return s.ResponseWriter
}
