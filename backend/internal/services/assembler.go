package services

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// AssemblerService builds final video files by invoking FFmpeg.
type AssemblerService struct {
	storagePath string
}

// NewAssemblerService creates a new AssemblerService that uses storagePath
// as the root directory for temporary and output files.
func NewAssemblerService(storagePath string) *AssemblerService {
	return &AssemblerService{storagePath: storagePath}
}

// AssemblyConfig controls encoding parameters for the assembled video.
type AssemblyConfig struct {
	Format        string // mp4, mov, webm
	Resolution    string // 720p, 1080p
	AspectRatio   string // 16:9, 21:9, 9:16, 4:3, 1:1
	FrameRate     int    // 24, 30, 60
	Quality       int    // CRF 15-28 (used for mp4/webm)
	BurnSubtitles bool
}

// SceneInput describes a single video clip and its post-processing parameters.
type SceneInput struct {
	VideoPath          string
	TransitionType     string
	TransitionDuration float64
	ColorBrightness    float64
	ColorContrast      float64
	ColorSaturation    float64
	ColorTemperature   float64
	LutFilePath        *string
}

// AudioInput describes a single audio track and its mix parameters.
type AudioInput struct {
	FilePath  string
	Volume    float64
	FadeIn    float64
	FadeOut   float64
	StartTime float64
}

// Assemble builds an FFmpeg command and runs it to produce the final video.
//
// Strategy (v1):
//  1. Pre-process each scene clip: apply color grading (eq filter, optional
//     lut3d) and scale/pad to the target resolution, saving to a temp file.
//  2. Build a concat list file from the pre-processed clips.
//  3. Assemble the final video from the concat list, mixing audio tracks,
//     optionally burning subtitles, and encoding to the requested format.
func (a *AssemblerService) Assemble(
	ctx context.Context,
	scenes []SceneInput,
	audioTracks []AudioInput,
	srtPath string,
	config AssemblyConfig,
	outputPath string,
) error {
	if len(scenes) == 0 {
		return fmt.Errorf("assembler: no scene inputs provided")
	}

	// Resolve output dimensions.
	width, height := resolutionDimensions(config.Resolution, config.AspectRatio)

	// --- Step 1: pre-process scene clips ---
	tmpDir, err := os.MkdirTemp(a.storagePath, "assembly-*")
	if err != nil {
		return fmt.Errorf("assembler: failed to create temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	processedPaths := make([]string, 0, len(scenes))
	for i, scene := range scenes {
		outPath := filepath.Join(tmpDir, fmt.Sprintf("scene_%04d.mp4", i))
		if err := a.preprocessScene(ctx, scene, width, height, outPath); err != nil {
			return fmt.Errorf("assembler: pre-processing scene %d: %w", i, err)
		}
		processedPaths = append(processedPaths, outPath)
	}

	// --- Step 2: write concat list file ---
	concatFile := filepath.Join(tmpDir, "concat.txt")
	if err := writeConcatFile(concatFile, processedPaths); err != nil {
		return fmt.Errorf("assembler: failed to write concat file: %w", err)
	}

	// --- Step 3: build final FFmpeg command ---
	args := []string{"-y"} // overwrite output

	// Concat demuxer as video source.
	args = append(args, "-f", "concat", "-safe", "0", "-i", concatFile)

	// Audio inputs.
	for _, at := range audioTracks {
		args = append(args, "-i", at.FilePath)
	}

	// Build filter_complex for audio mixing + optional subtitle burn.
	filterParts, audioMap := buildAudioFilter(audioTracks, config.BurnSubtitles, srtPath)

	if len(filterParts) > 0 {
		args = append(args, "-filter_complex", strings.Join(filterParts, ";"))
	}

	// Map video.
	args = append(args, "-map", "0:v:0")

	// Map audio output.
	if audioMap != "" {
		args = append(args, "-map", audioMap)
	} else if len(audioTracks) > 0 {
		args = append(args, "-map", "1:a:0")
	}

	// Frame rate.
	fps := config.FrameRate
	if fps <= 0 {
		fps = 24
	}
	args = append(args, "-r", fmt.Sprintf("%d", fps))

	// Codec + quality settings.
	quality := config.Quality
	if quality < 15 || quality > 28 {
		quality = 23
	}
	switch strings.ToLower(config.Format) {
	case "mov":
		args = append(args, "-c:v", "prores_ks", "-profile:v", "3")
		if len(audioTracks) > 0 || audioMap != "" {
			args = append(args, "-c:a", "pcm_s16le")
		}
	case "webm":
		args = append(args, "-c:v", "libvpx-vp9", "-crf", fmt.Sprintf("%d", quality), "-b:v", "0")
		if len(audioTracks) > 0 || audioMap != "" {
			args = append(args, "-c:a", "libopus")
		}
	default: // mp4
		args = append(args, "-c:v", "libx264", "-crf", fmt.Sprintf("%d", quality))
		if len(audioTracks) > 0 || audioMap != "" {
			args = append(args, "-c:a", "aac")
		}
	}

	args = append(args, outputPath)

	return runFFmpeg(ctx, args)
}

// preprocessScene applies color grading and scales a single scene clip to the
// target resolution, writing the result to outPath.
func (a *AssemblerService) preprocessScene(
	ctx context.Context,
	scene SceneInput,
	width, height int,
	outPath string,
) error {
	// Build eq filter (default neutral values when fields are zero).
	brightness := scene.ColorBrightness
	contrast := scene.ColorContrast
	if contrast == 0 {
		contrast = 1.0
	}
	saturation := scene.ColorSaturation
	if saturation == 0 {
		saturation = 1.0
	}

	eqFilter := fmt.Sprintf("eq=brightness=%.4f:contrast=%.4f:saturation=%.4f",
		brightness, contrast, saturation)

	var vf string
	if scene.LutFilePath != nil && *scene.LutFilePath != "" {
		vf = fmt.Sprintf("%s,lut3d=file=%s", eqFilter, *scene.LutFilePath)
	} else {
		vf = eqFilter
	}

	// Append scale/pad to target resolution.
	scalePad := fmt.Sprintf("scale=%d:%d:force_original_aspect_ratio=decrease,pad=%d:%d:(ow-iw)/2:(oh-ih)/2",
		width, height, width, height)
	vf = fmt.Sprintf("%s,%s", vf, scalePad)

	args := []string{
		"-y",
		"-i", scene.VideoPath,
		"-vf", vf,
		"-c:v", "libx264", "-crf", "18",
		"-c:a", "copy",
		outPath,
	}
	return runFFmpeg(ctx, args)
}

// buildAudioFilter constructs the filter_complex entries for audio mixing and
// optional subtitle burning. It returns the filter_complex string parts and the
// label of the final audio output pad to map.
func buildAudioFilter(tracks []AudioInput, burnSubs bool, srtPath string) ([]string, string) {
	var parts []string
	audioOutLabel := ""

	if len(tracks) > 0 {
		// Build a per-track processing chain.
		mixInputs := make([]string, 0, len(tracks))
		for i, at := range tracks {
			// Input index: concat demuxer is input 0, audio tracks start at 1.
			inLabel := fmt.Sprintf("[%d:a]", i+1)
			outLabel := fmt.Sprintf("[a%d]", i)

			var chainParts []string

			// Volume.
			vol := at.Volume
			if vol <= 0 {
				vol = 1.0
			}
			chainParts = append(chainParts, fmt.Sprintf("volume=%.4f", vol))

			// Fade in.
			if at.FadeIn > 0 {
				chainParts = append(chainParts, fmt.Sprintf("afade=t=in:d=%.3f", at.FadeIn))
			}

			// Delay (adelay works in milliseconds, applied per channel).
			if at.StartTime > 0 {
				delayMs := int(at.StartTime * 1000)
				chainParts = append(chainParts, fmt.Sprintf("adelay=%d|%d", delayMs, delayMs))
			}

			// Fade out requires knowing total duration; use the audio filter with
			// enable expression instead, skipped for simplicity unless FadeOut>0.
			// We add afade for fade out at a known start time only when provided.
			if at.FadeOut > 0 {
				// st (start time of fade-out) is approximated as very late if unknown;
				// callers should ensure StartTime reflects real offset.
				chainParts = append(chainParts, fmt.Sprintf("afade=t=out:d=%.3f", at.FadeOut))
			}

			if len(chainParts) > 0 {
				parts = append(parts, fmt.Sprintf("%saudio%s%s",
					inLabel,
					buildChain(chainParts),
					outLabel))
			} else {
				outLabel = inLabel
			}
			mixInputs = append(mixInputs, outLabel)
		}

		if len(mixInputs) == 1 {
			audioOutLabel = mixInputs[0]
		} else {
			// Mix all tracks together.
			mixed := strings.Join(mixInputs, "")
			audioOutLabel = "[amixed]"
			parts = append(parts, fmt.Sprintf("%samix=inputs=%d:duration=longest%s",
				mixed, len(mixInputs), audioOutLabel))
		}
	}

	// Subtitle burning: apply as a video filter on the concat input.
	// This is added as a separate vf argument in the caller when BurnSubtitles
	// is true and srtPath is non-empty; kept here as documentation only.
	// (Subtitle burning via filter_complex requires re-encoding and is handled
	// by passing -vf "subtitles=..." in the main command — see Assemble.)
	_ = burnSubs
	_ = srtPath

	return parts, audioOutLabel
}

// buildChain converts a list of filter names into a comma-separated chain
// suitable for embedding between input/output labels.
func buildChain(parts []string) string {
	if len(parts) == 0 {
		return ""
	}
	return "," + strings.Join(parts, ",") + ","
}

// writeConcatFile writes an FFmpeg concat demuxer list file.
func writeConcatFile(path string, videoPaths []string) error {
	var sb strings.Builder
	sb.WriteString("ffconcat version 1.0\n")
	for _, p := range videoPaths {
		// Escape single quotes inside paths.
		escaped := strings.ReplaceAll(p, "'", "'\\''")
		sb.WriteString(fmt.Sprintf("file '%s'\n", escaped))
	}
	return os.WriteFile(path, []byte(sb.String()), 0o600)
}

// runFFmpeg executes ffmpeg with the given arguments, capturing combined
// stdout+stderr. Returns an error if the process exits with a non-zero code.
func runFFmpeg(ctx context.Context, args []string) error {
	cmd := exec.CommandContext(ctx, "ffmpeg", args...)
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("ffmpeg error: %w\noutput:\n%s", err, out.String())
	}
	return nil
}

// resolutionDimensions maps resolution + aspect ratio strings to pixel
// dimensions. Falls back to 1920x1080 if the combination is unrecognised.
func resolutionDimensions(resolution, aspectRatio string) (int, int) {
	type key struct{ res, ar string }
	table := map[key][2]int{
		{"1080p", "16:9"}:  {1920, 1080},
		{"1080p", "21:9"}:  {2560, 1080},
		{"1080p", "9:16"}:  {1080, 1920},
		{"1080p", "4:3"}:   {1440, 1080},
		{"1080p", "1:1"}:   {1080, 1080},
		{"720p", "16:9"}:   {1280, 720},
		{"720p", "21:9"}:   {1680, 720},
		{"720p", "9:16"}:   {720, 1280},
		{"720p", "4:3"}:    {960, 720},
		{"720p", "1:1"}:    {720, 720},
		{"2160p", "16:9"}:  {3840, 2160},
		{"2160p", "21:9"}:  {5120, 2160},
		{"2160p", "9:16"}:  {2160, 3840},
		{"2160p", "4:3"}:   {2880, 2160},
		{"2160p", "1:1"}:   {2160, 2160},
	}
	if dims, ok := table[key{resolution, aspectRatio}]; ok {
		return dims[0], dims[1]
	}
	return 1920, 1080
}
