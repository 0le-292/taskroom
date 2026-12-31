package main

import (
	"time"

	"github.com/pocketbase/pocketbase/tools/types"
)

// clock is where every rule that depends on the day or the time gets it from.
// Only tests replace it, to stand at midnight or at the turn of a year.
var clock = time.Now

func nowDateTime() types.DateTime {
	now, _ := types.ParseDateTime(clock())
	return now
}
