package main

import (
	"os"
	"os/exec"
	"regexp"
	"strings"
	"testing"
)

func TestZZMutants(t *testing.T) {
	if os.Getenv("MUTANT") != "" || os.Getenv("GITHUB_ACTIONS") == "" {
		t.Skip()
	}
	failed := regexp.MustCompile(`(?m)^--- FAIL: (\S+)`)
	names := "Blocker|Freed|Freeing|Frees|ProjectRemoves|ProjectFrees|ProjectKeeps|OtherChanges|StatusAndTrash|M3Data"
	for _, m := range []string{"none", "move-always-frees", "remaining-only-available", "check-outside-tx", "no-owner-check", "no-project-check", "no-project-ok",
		"loop-ignores-done", "loop-ignores-trash", "loop-two-steps", "self", "no-free-on-unlink", "free-without-change",
		"move-keeps", "move-one-direction", "move-removes-all", "move-self-not-freed", "no-free-on-trash",
		"waiting-does-not-block", "no-free", "complete-removes-links", "free-touches-others",
		"free-ignores-other-blockers", "free-clears-star", "update-allowed", "read-all", "no-cascade", "duplicates", "migration-touches"} {
		cmd := exec.Command(os.Args[0], "-test.run", names)
		cmd.Env = append(os.Environ(), "MUTANT="+m)
		out, _ := cmd.CombinedOutput()
		var hits []string
		for _, h := range failed.FindAllStringSubmatch(string(out), -1) {
			hits = append(hits, h[1])
		}
		t.Logf("MUTANT %s: %d %s", m, len(hits), strings.Join(hits, " "))
		if m == "none" && len(hits) > 0 {
			t.Log(string(out))
		}
	}
	t.Error("Bericht")
}
