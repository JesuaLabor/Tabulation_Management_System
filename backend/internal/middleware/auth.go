package middleware

import (
	"context"
	"net/http"
	"strings"

	"pageant-tabulation/internal/cqrs/queries"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type contextKey string

const JudgeIDKey contextKey = "judge_id"

func JudgeAuthMiddleware(judgeQuery *queries.JudgeQueryHandler) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			accessKey := r.Header.Get("X-Access-Key")
			if accessKey == "" {
				// Try query parameter
				accessKey = r.URL.Query().Get("access_key")
			}

			if accessKey == "" {
				http.Error(w, "Access key required", http.StatusUnauthorized)
				return
			}

			judge, err := judgeQuery.GetJudgeByAccessKey(r.Context(), accessKey)
			if err != nil {
				http.Error(w, "Invalid access key", http.StatusUnauthorized)
				return
			}

			// Check judge status - allow "Accepted" and "Active" judges
			// "Accepted" = Approved and can log in (fully functional)
			// "Active" = Currently logged in/using the system
			switch judge.Status {
			case "Accepted", "Active":
				// Allow access
			case "Pending":
				http.Error(w, "Access denied: Your account is pending approval", http.StatusForbidden)
				return
			case "Declined":
				http.Error(w, "Access denied: Your account has been declined", http.StatusForbidden)
				return
			default:
				http.Error(w, "Access denied: Invalid account status", http.StatusForbidden)
				return
			}

			// Add judge ID to context
			ctx := context.WithValue(r.Context(), JudgeIDKey, judge.ID)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// CORS returns a middleware that sets CORS headers. origins is a comma-separated
// list of allowed origins; pass "*" to allow all (dev only).
func CORS(origins string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if origins == "*" {
				w.Header().Set("Access-Control-Allow-Origin", "*")
			} else if origin != "" {
				for _, allowed := range strings.Split(origins, ",") {
					if strings.TrimSpace(allowed) == origin {
						w.Header().Set("Access-Control-Allow-Origin", origin)
						w.Header().Set("Vary", "Origin")
						break
					}
				}
			}
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Access-Key, Authorization")

			if r.Method == "OPTIONS" {
				w.WriteHeader(http.StatusOK)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func GetJudgeIDFromContext(ctx context.Context) (primitive.ObjectID, bool) {
	judgeID, ok := ctx.Value(JudgeIDKey).(primitive.ObjectID)
	return judgeID, ok
}

func AdminAuthMiddleware(adminKey string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := r.Header.Get("Authorization")
			if authHeader == "" {
				http.Error(w, "Authorization required", http.StatusUnauthorized)
				return
			}

			parts := strings.Split(authHeader, " ")
			if len(parts) != 2 || parts[0] != "Bearer" {
				http.Error(w, "Invalid authorization format", http.StatusUnauthorized)
				return
			}

			token := parts[1]
			// Accept JWT tokens
			if _, err := ValidateAdminToken(token, adminKey); err == nil {
				next.ServeHTTP(w, r)
				return
			}
			// Backward compat: accept the raw admin key for existing clients
			if token == adminKey {
				next.ServeHTTP(w, r)
				return
			}

			http.Error(w, "Invalid or expired token", http.StatusUnauthorized)
		})
	}
}
