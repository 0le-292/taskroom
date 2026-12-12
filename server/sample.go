package main

import (
	"github.com/pocketbase/pocketbase/core"
	"github.com/spf13/cobra"
)

// newSampleCommand: Beispieldaten für die Abnahme (noch leer, roter Lauf).
func newSampleCommand(app core.App) *cobra.Command {
	return &cobra.Command{Use: "sample", RunE: func(*cobra.Command, []string) error { return nil }}
}
