package services

import (
	"fmt"
	"net/smtp"
	"os"
	"strings"
)

type EmailService struct {
	enabled  bool
	host     string
	port     string
	user     string
	password string
	from     string
}

// NewEmailService creates a new EmailService. Email is disabled if SMTP_HOST is not set.
func NewEmailService() *EmailService {
	host := os.Getenv("SMTP_HOST")
	return &EmailService{
		enabled:  host != "",
		host:     host,
		port:     getEmailEnv("SMTP_PORT", "587"),
		user:     os.Getenv("SMTP_USER"),
		password: os.Getenv("SMTP_PASSWORD"),
		from:     getEmailEnv("SMTP_FROM", os.Getenv("SMTP_USER")),
	}
}

func getEmailEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// SendJudgeWelcome sends a welcome email to a newly created judge.
func (s *EmailService) SendJudgeWelcome(to, judgeName, accessKey, eventName string) {
	if !s.enabled || to == "" {
		return
	}
	subject := fmt.Sprintf("Welcome to %s – Your Judge Access Details", eventName)
	body := fmt.Sprintf(
		"Dear %s,\r\n\r\n"+
			"You have been registered as a judge for %s.\r\n\r\n"+
			"Your access key is: %s\r\n\r\n"+
			"Please keep this key confidential. You will need it to log in to the judging system.\r\n\r\n"+
			"Best regards,\r\nTabulation Team",
		judgeName, eventName, accessKey,
	)
	_ = s.send(to, subject, body)
}

// SendJudgeApproved notifies a judge that their account has been approved.
func (s *EmailService) SendJudgeApproved(to, judgeName, accessKey, eventName string) {
	if !s.enabled || to == "" {
		return
	}
	subject := fmt.Sprintf("Your judge account for %s has been approved", eventName)
	body := fmt.Sprintf(
		"Dear %s,\r\n\r\n"+
			"Your judge account for %s has been approved. You may now log in.\r\n\r\n"+
			"Your access key is: %s\r\n\r\n"+
			"Best regards,\r\nTabulation Team",
		judgeName, eventName, accessKey,
	)
	_ = s.send(to, subject, body)
}

func (s *EmailService) send(to, subject, body string) error {
	addr := s.host + ":" + s.port
	msg := strings.Join([]string{
		"From: " + s.from,
		"To: " + to,
		"Subject: " + subject,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		body,
	}, "\r\n")

	var auth smtp.Auth
	if s.user != "" && s.password != "" {
		auth = smtp.PlainAuth("", s.user, s.password, s.host)
	}

	return smtp.SendMail(addr, auth, s.from, []string{to}, []byte(msg))
}
