package models

import "testing"

func TestNormalizeAccessKey(t *testing.T) {
	cases := map[string]string{
		"K7QM-2XRP-9HDT":   "K7QM-2XRP-9HDT",
		"k7qm2xrp9hdt":     "K7QM-2XRP-9HDT",
		" k7qm 2xrp 9hdt ": "K7QM-2XRP-9HDT",
		"anareyes4821":     "anareyes4821",   // an older key is left as it is
		"K7QM-2XRP-9HD0":   "K7QM-2XRP-9HD0", // 0 is not in the alphabet, so not a new-style key
		"":                 "",
	}
	for in, want := range cases {
		if got := NormalizeAccessKey(in); got != want {
			t.Errorf("NormalizeAccessKey(%q) = %q, want %q", in, got, want)
		}
	}
}
