package services

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// SubtitleService generates SRT subtitle files from scene timing data.
type SubtitleService struct{}

// NewSubtitleService creates a new SubtitleService.
func NewSubtitleService() *SubtitleService {
	return &SubtitleService{}
}

// SceneTimingInfo holds timing data for subtitle generation.
type SceneTimingInfo struct {
	StartTime     float64
	EndTime       float64
	VoiceoverText string
}

// GenerateSRT creates SRT subtitle file content from scene timing data.
// Scenes without voiceover text are skipped. Long lines are split into
// chunks of at most 42 characters, with at most 2 lines per SRT entry.
func (s *SubtitleService) GenerateSRT(scenes []SceneTimingInfo) string {
	var sb strings.Builder
	entryIndex := 1

	for _, scene := range scenes {
		text := strings.TrimSpace(scene.VoiceoverText)
		if text == "" {
			continue
		}

		chunks := splitIntoChunks(text, 42, 2)
		totalDuration := scene.EndTime - scene.StartTime
		if totalDuration <= 0 {
			totalDuration = 3.0
		}
		numChunks := len(chunks)
		chunkDuration := totalDuration / float64(numChunks)

		for i, chunk := range chunks {
			chunkStart := scene.StartTime + float64(i)*chunkDuration
			chunkEnd := chunkStart + chunkDuration

			// Add a small gap between entries to avoid subtitle collision.
			displayStart := chunkStart + 0.5
			if displayStart >= chunkEnd {
				displayStart = chunkStart
			}

			sb.WriteString(fmt.Sprintf("%d\n", entryIndex))
			sb.WriteString(fmt.Sprintf("%s --> %s\n", formatSRTTime(displayStart), formatSRTTime(chunkEnd)))
			sb.WriteString(chunk)
			sb.WriteString("\n\n")
			entryIndex++
		}
	}

	return sb.String()
}

// formatSRTTime converts a float64 number of seconds into an SRT timestamp
// of the form HH:MM:SS,mmm.
func formatSRTTime(seconds float64) string {
	if seconds < 0 {
		seconds = 0
	}
	totalMs := int(seconds * 1000)
	ms := totalMs % 1000
	totalSecs := totalMs / 1000
	secs := totalSecs % 60
	totalMins := totalSecs / 60
	mins := totalMins % 60
	hours := totalMins / 60
	return fmt.Sprintf("%02d:%02d:%02d,%03d", hours, mins, secs, ms)
}

// splitIntoChunks splits text into groups of at most maxLinesPerEntry lines,
// where each line is at most maxCharsPerLine characters. Words are not broken
// mid-word where possible.
func splitIntoChunks(text string, maxCharsPerLine, maxLinesPerEntry int) []string {
	words := strings.Fields(text)
	if len(words) == 0 {
		return nil
	}

	// First, pack words into individual lines.
	var lines []string
	var currentLine strings.Builder
	for _, word := range words {
		wordLen := utf8.RuneCountInString(word)
		if currentLine.Len() == 0 {
			// Start a new line.
			if wordLen > maxCharsPerLine {
				// Word itself exceeds the limit; hard-break it.
				for utf8.RuneCountInString(word) > maxCharsPerLine {
					lines = append(lines, string([]rune(word)[:maxCharsPerLine]))
					word = string([]rune(word)[maxCharsPerLine:])
				}
				currentLine.WriteString(word)
			} else {
				currentLine.WriteString(word)
			}
		} else {
			// Would adding this word exceed the line limit?
			if currentLine.Len()+1+wordLen > maxCharsPerLine {
				lines = append(lines, currentLine.String())
				currentLine.Reset()
				if wordLen > maxCharsPerLine {
					runes := []rune(word)
					for len(runes) > maxCharsPerLine {
						lines = append(lines, string(runes[:maxCharsPerLine]))
						runes = runes[maxCharsPerLine:]
					}
					currentLine.WriteString(string(runes))
				} else {
					currentLine.WriteString(word)
				}
			} else {
				currentLine.WriteString(" ")
				currentLine.WriteString(word)
			}
		}
	}
	if currentLine.Len() > 0 {
		lines = append(lines, currentLine.String())
	}

	// Group lines into chunks of maxLinesPerEntry.
	var chunks []string
	for i := 0; i < len(lines); i += maxLinesPerEntry {
		end := i + maxLinesPerEntry
		if end > len(lines) {
			end = len(lines)
		}
		chunks = append(chunks, strings.Join(lines[i:end], "\n"))
	}
	return chunks
}
